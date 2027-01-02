use super::cache::FrameCache;
use super::config::PreviewConfig;
use super::error::PreviewError;
use super::frame::PreviewFrame;
use super::media::{FrameKey, MediaStamp};
use super::mpv::MpvProducer;
use super::producer::{CancelFlag, FrameProducer, GrabOutcome};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, Weak};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};
use windows::Win32::Graphics::Direct3D11::ID3D11Device;

macro_rules! ptrace {
    ($($arg:tt)*) => {
        if std::env::var_os("PREVIEW_TRACE").is_some() {
            eprintln!("[pv] {}", format_args!($($arg)*));
        }
    };
}

struct Request {
    generation: u64,
    key: FrameKey,
    time_secs: f64,
    created_at: Instant,
    /// True when the request arrived inside a burst of rapid cursor updates.
    burst: bool,
}

#[derive(Clone, Debug)]
pub struct Delivery {
    pub generation: u64,
    /// Full source identity and bucket/mode of the request that produced this
    /// delivery. Consumers must verify both source identity and generation.
    pub key: FrameKey,
    pub cache_hit: bool,
    pub latency_ms: f64,
    /// When the request that produced this frame was created.
    pub requested_at: Instant,
    pub result: Result<Arc<PreviewFrame>, String>,
}

impl Delivery {
    pub fn source(&self) -> &MediaStamp {
        &self.key.media
    }

    /// Consumer-side identity check: source must match and the delivery must
    /// not be older than the minimum generation the UI currently expects.
    pub fn matches(&self, source: &MediaStamp, min_generation: u64) -> bool {
        self.generation >= min_generation && &self.key.media == source && self.result.is_ok()
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct StatsSnapshot {
    pub requests: u64,
    pub delivered: u64,
    pub errors: u64,
    pub cache_hits: u64,
    pub cache_misses: u64,
    pub superseded_pending: u64,
    pub cancelled_inflight: u64,
    pub open_timeouts: u64,
    pub grab_timeouts: u64,
    pub prefetch_timeouts: u64,
    pub stale_dropped: u64,
    pub prefetched: u64,
    pub prefetch_errors: u64,
    pub cold_opens: u64,
    pub close_ops: u64,
    pub idle_releases: u64,
    pub frames_rendered: u64,
    pub cache_entries: usize,
    pub cache_bytes: usize,
    pub cache_evictions: u64,
    pub producer_open: bool,
    pub last_open_ms: f64,
    pub last_close_ms: f64,
    pub last_release_ms: f64,
    pub prefetch_samples_ms: Vec<f64>,
    /// Explicit `cancel()` calls (pointer leave / UI dismissal).
    pub explicit_cancels: u64,
    pub cancelled_pending: u64,
    /// Explicit `reset()` / `recover()` calls (media switch / device reset).
    pub resets: u64,
    pub recoveries: u64,
    /// Cache misses that entered trailing hover debounce.
    pub debounced: u64,
    /// Source identity mismatches (path/len/mtime changed or producer path mismatch).
    pub source_mismatches: u64,
    pub media_switches: u64,
    pub latest_generation: Option<u64>,
}

impl StatsSnapshot {
    pub fn prefetch_percentiles(&self) -> super::util::Percentiles {
        super::util::percentiles(&self.prefetch_samples_ms)
    }
}

struct SubscriberSlot {
    slot: Mutex<Option<Arc<Delivery>>>,
    cv: Condvar,
    closed: AtomicBool,
}

impl SubscriberSlot {
    fn new() -> Self {
        Self {
            slot: Mutex::new(None),
            cv: Condvar::new(),
            closed: AtomicBool::new(false),
        }
    }

    fn publish(&self, delivery: Arc<Delivery>) {
        if self.closed.load(Ordering::Acquire) {
            return;
        }
        let mut guard = self.slot.lock().unwrap_or_else(|error| error.into_inner());
        if self.closed.load(Ordering::Acquire) {
            return;
        }
        // Latest-wins bounded slot: the worker never waits for a slow
        // consumer, an unread older frame is simply overwritten.
        *guard = Some(delivery);
        drop(guard);
        self.cv.notify_all();
    }

    fn close(&self) {
        self.closed.store(true, Ordering::Release);
        self.cv.notify_all();
    }
}

/// Non-blocking, latest-wins delivery channel for event-loop driven UIs.
/// `try_recv` never blocks; the worker only replaces a single slot and never
/// waits for the consumer.
pub struct DeliverySubscription {
    slot: Arc<SubscriberSlot>,
}

impl DeliverySubscription {
    pub fn try_recv(&self) -> Option<Arc<Delivery>> {
        self.slot
            .slot
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .take()
    }

    pub fn recv_timeout(&self, timeout: Duration) -> Result<Arc<Delivery>, PreviewError> {
        let deadline = Instant::now() + timeout;
        let mut guard = self
            .slot
            .slot
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        loop {
            if let Some(delivery) = guard.take() {
                return Ok(delivery);
            }
            if self.slot.closed.load(Ordering::Acquire) {
                return Err(PreviewError::Shutdown);
            }
            let now = Instant::now();
            if now >= deadline {
                return Err(PreviewError::Timeout("no delivery within timeout".into()));
            }
            let (next, _) = self
                .slot
                .cv
                .wait_timeout(guard, deadline - now)
                .unwrap_or_else(|error| error.into_inner());
            guard = next;
        }
    }

    pub fn close(&self) {
        self.slot.close();
    }
}

impl Drop for DeliverySubscription {
    fn drop(&mut self) {
        self.slot.close();
    }
}

struct State {
    pending: Option<Request>,
    latest: Option<Arc<Delivery>>,
    current_token: u64,
    current_source: Option<MediaStamp>,
    active_request: bool,
    cancel_floor: u64,
    next_generation: u64,
    reset_requested: bool,
    /// True while the worker is processing a foreground request.
    processing: bool,
    /// True while the worker is decoding an idle prefetch. A new hover
    /// request interrupts that prefetch so it never delays a visible frame.
    prefetching: bool,
    last_request_at: Option<Instant>,
    subscribers: Vec<Weak<SubscriberSlot>>,
}

struct Shared {
    config: PreviewConfig,
    state: Mutex<State>,
    request_cv: Condvar,
    result_cv: Condvar,
    stats: Mutex<StatsSnapshot>,
    cancel: CancelFlag,
    shutdown: AtomicBool,
    wake: Box<dyn Fn() + Send + Sync>,
}

pub struct PreviewService {
    shared: Arc<Shared>,
    worker: Option<JoinHandle<()>>,
}

impl PreviewService {
    pub fn new(config: PreviewConfig) -> Result<Self, PreviewError> {
        Self::with_wakeup(config, || {})
    }

    pub fn with_wakeup(
        config: PreviewConfig,
        wake: impl Fn() + Send + Sync + 'static,
    ) -> Result<Self, PreviewError> {
        let producer = Box::new(MpvProducer::new(config.producer.clone()));
        Self::start(config, producer, Box::new(wake))
    }

    pub fn with_display_device(
        config: PreviewConfig,
        device: ID3D11Device,
        wake: impl Fn() + Send + Sync + 'static,
    ) -> Result<Self, PreviewError> {
        let producer = Box::new(MpvProducer::for_display(
            config.producer.clone(),
            Some(device),
        ));
        Self::start(config, producer, Box::new(wake))
    }

    pub fn with_producer(
        config: PreviewConfig,
        producer: Box<dyn FrameProducer>,
    ) -> Result<Self, PreviewError> {
        Self::start(config, producer, Box::new(|| {}))
    }

    fn start(
        config: PreviewConfig,
        producer: Box<dyn FrameProducer>,
        wake: Box<dyn Fn() + Send + Sync>,
    ) -> Result<Self, PreviewError> {
        if config.bucket_ms == 0 {
            return Err(PreviewError::Config(
                "bucket_ms must be greater than zero".into(),
            ));
        }
        if config.burst_window_ms == 0 {
            return Err(PreviewError::Config(
                "burst_window_ms must be greater than zero".into(),
            ));
        }
        let shared = Arc::new(Shared {
            config,
            state: Mutex::new(State {
                pending: None,
                latest: None,
                current_token: 0,
                current_source: None,
                active_request: false,
                cancel_floor: 0,
                next_generation: 0,
                reset_requested: false,
                processing: false,
                prefetching: false,
                last_request_at: None,
                subscribers: Vec::new(),
            }),
            request_cv: Condvar::new(),
            result_cv: Condvar::new(),
            stats: Mutex::new(StatsSnapshot::default()),
            cancel: Arc::new(AtomicU64::new(0)),
            shutdown: AtomicBool::new(false),
            wake,
        });
        let worker_shared = Arc::clone(&shared);
        let worker = thread::Builder::new()
            .name("preview-worker".into())
            .spawn(move || worker_loop(producer, worker_shared))
            .map_err(|error| PreviewError::Io(format!("spawn worker: {error}")))?;
        Ok(Self {
            shared,
            worker: Some(worker),
        })
    }

    pub fn request(&self, path: &Path, time_secs: f64) -> Result<u64, PreviewError> {
        if self.shared.shutdown.load(Ordering::Acquire) {
            return Err(PreviewError::Shutdown);
        }
        // Filesystem metadata is read outside the service lock.
        let media = MediaStamp::from_path(path)?;
        self.request_stamped(media, time_secs)
    }

    pub fn request_stamped(&self, media: MediaStamp, time_secs: f64) -> Result<u64, PreviewError> {
        let key = FrameKey::new(
            media.clone(),
            time_secs,
            self.shared.config.bucket_ms,
            self.shared.config.seek_mode,
        );
        let bucket_ms = key.bucket_ms;
        let now = Instant::now();
        let mut state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if self.shared.shutdown.load(Ordering::Acquire) {
            return Err(PreviewError::Shutdown);
        }
        let generation = state.next_generation.wrapping_add(1);
        state.next_generation = generation;
        let replaced = state.pending.take();
        let burst = replaced.is_some()
            || state.processing
            || state.last_request_at.is_some_and(|previous| {
                now.saturating_duration_since(previous) < self.shared.config.burst_window()
            });
        let source_changed = state
            .current_source
            .as_ref()
            .is_some_and(|previous| previous != &media);
        let preempt_prefetch = state.prefetching;
        if source_changed {
            // Never keep an old-source frame reachable via `latest()` after
            // the consumer switches to a different media file.
            state.latest = None;
            // Old-generation waiters cancel; the new generation stays above the floor.
            state.cancel_floor = state.cancel_floor.max(generation.saturating_sub(1));
        }
        state.current_token = generation;
        state.current_source = Some(media);
        state.active_request = true;
        state.last_request_at = Some(now);
        state.pending = Some(Request {
            generation,
            key,
            time_secs: time_secs.max(0.0),
            created_at: now,
            burst,
        });
        if preempt_prefetch {
            state.prefetching = false;
        }
        // Hover updates on the same source do not cancel an in-flight decode:
        // the worker finishes that frame and then moves to the latest pending
        // request. Explicit cancel/reset/stop, source changes and an idle
        // prefetch are interrupted through this epoch flag.
        if source_changed || preempt_prefetch {
            self.shared.cancel.store(generation, Ordering::Release);
        }
        let had_replaced = replaced.is_some();
        drop(state);
        ptrace!(
            "request gen={generation} bucket={bucket_ms} burst={burst} replaced={had_replaced} source_changed={source_changed}"
        );
        {
            let mut stats = self
                .shared
                .stats
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            stats.requests += 1;
            if had_replaced {
                stats.superseded_pending += 1;
            }
            if source_changed {
                stats.latest_generation = None;
            }
        }
        self.shared.request_cv.notify_one();
        Ok(generation)
    }

    /// Explicit cancellation for pointer leave / hidden timeline / UI
    /// dismissal. Invalidates pending and in-flight work, clears the latest
    /// delivery and wakes waiters with `PreviewError::Cancelled`. The warm
    /// producer stays open for fast re-entry and is closed by idle release.
    pub fn cancel(&self) -> u64 {
        self.invalidate(false, false)
    }

    /// Explicit reset for media-change / UI teardown. Cancels work, drops the
    /// current cache/latest delivery and asks the worker to close the current
    /// producer before it handles any newer request.
    pub fn reset(&self) -> u64 {
        self.invalidate(true, false)
    }

    /// Same as `reset()` but tracked separately for recovery after a device
    /// or decoder error. The next request lazily opens a fresh producer.
    pub fn recover(&self) -> u64 {
        self.invalidate(true, true)
    }

    fn invalidate(&self, reset: bool, recovery: bool) -> u64 {
        let mut state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let generation = state.next_generation.wrapping_add(1);
        state.next_generation = generation;
        state.current_token = generation;
        state.active_request = false;
        state.cancel_floor = generation;
        let had_pending = state.pending.take().is_some();
        state.latest = None;
        state.current_source = None;
        state.last_request_at = None;
        state.processing = false;
        if reset {
            state.reset_requested = true;
        }
        self.shared.cancel.store(generation, Ordering::Release);
        drop(state);
        ptrace!(
            "invalidate gen={generation} reset={reset} recovery={recovery} had_pending={had_pending}"
        );
        {
            let mut stats = self
                .shared
                .stats
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            if reset {
                stats.resets += 1;
                if recovery {
                    stats.recoveries += 1;
                }
            } else {
                stats.explicit_cancels += 1;
            }
            if had_pending {
                stats.cancelled_pending += 1;
            }
            stats.latest_generation = None;
        }
        self.shared.request_cv.notify_all();
        self.shared.result_cv.notify_all();
        generation
    }

    pub fn latest(&self) -> Option<Arc<Delivery>> {
        self.shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .latest
            .clone()
    }

    /// Non-blocking poll for consumers that render from an event loop.
    pub fn try_latest_since(&self, min_generation: u64) -> Option<Arc<Delivery>> {
        let state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state
            .latest
            .as_ref()
            .filter(|delivery| delivery.generation >= min_generation)
            .cloned()
    }

    pub fn subscribe(&self) -> DeliverySubscription {
        let slot = Arc::new(SubscriberSlot::new());
        let mut state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.subscribers.retain(|weak| weak.strong_count() > 0);
        if self.shared.shutdown.load(Ordering::Acquire) {
            slot.close();
        } else {
            state.subscribers.push(Arc::downgrade(&slot));
        }
        DeliverySubscription { slot }
    }

    pub fn is_current(&self, generation: u64) -> bool {
        let state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.active_request && state.current_token == generation
    }

    /// Full consumer-side validation: expected source identity, minimum
    /// generation, successful result and that the service has not moved on to
    /// a newer request/cancel in the meantime.
    pub fn validate_delivery(
        &self,
        delivery: &Delivery,
        expected_source: &MediaStamp,
        min_generation: u64,
    ) -> bool {
        if !delivery.matches(expected_source, min_generation) {
            return false;
        }
        let state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.active_request
            && state.current_token == delivery.generation
            && state.current_source.as_ref() == Some(expected_source)
    }

    /// Validation for progressive hover previews: the source must still be
    /// active and the delivery must belong to this hover session, while a
    /// newer request may already be pending behind it.
    pub fn validate_display_delivery(
        &self,
        delivery: &Delivery,
        expected_source: &MediaStamp,
        min_generation: u64,
    ) -> bool {
        if !delivery.matches(expected_source, min_generation) {
            return false;
        }
        let state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.active_request
            && state.current_source.as_ref() == Some(expected_source)
            && state.current_token >= delivery.generation
    }

    pub fn wait_for(
        &self,
        generation: u64,
        timeout: Duration,
    ) -> Result<Arc<Delivery>, PreviewError> {
        let deadline = Instant::now() + timeout;
        let mut state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        loop {
            if self.shared.shutdown.load(Ordering::Acquire) {
                return Err(PreviewError::Shutdown);
            }
            if let Some(delivery) = state.latest.as_ref()
                && delivery.generation >= generation
            {
                return Ok(Arc::clone(delivery));
            }
            if state.cancel_floor >= generation {
                return Err(PreviewError::Cancelled);
            }
            let now = Instant::now();
            if now >= deadline {
                return Err(PreviewError::Timeout(format!(
                    "no delivery for generation {generation} within {timeout:?}"
                )));
            }
            let (next, _) = self
                .shared
                .result_cv
                .wait_timeout(state, deadline - now)
                .unwrap_or_else(|error| error.into_inner());
            state = next;
        }
    }

    pub fn stats(&self) -> StatsSnapshot {
        self.shared
            .stats
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clone()
    }

    pub fn stop(&mut self) {
        if let Some(worker) = self.worker.take() {
            self.shared.shutdown.store(true, Ordering::Release);
            {
                let mut state = self
                    .shared
                    .state
                    .lock()
                    .unwrap_or_else(|error| error.into_inner());
                let generation = state.next_generation.wrapping_add(1);
                state.next_generation = generation;
                state.current_token = generation;
                state.cancel_floor = generation;
                state.active_request = false;
                state.pending = None;
                state.latest = None;
                self.shared.cancel.store(generation, Ordering::Release);
            }
            self.shared.request_cv.notify_all();
            self.shared.result_cv.notify_all();
            let _ = worker.join();
            let subscribers: Vec<Arc<SubscriberSlot>> = {
                let mut state = self
                    .shared
                    .state
                    .lock()
                    .unwrap_or_else(|error| error.into_inner());
                state
                    .subscribers
                    .drain(..)
                    .filter_map(|weak| weak.upgrade())
                    .collect()
            };
            for subscriber in subscribers {
                subscriber.close();
            }
            let mut stats = self
                .shared
                .stats
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            stats.latest_generation = None;
        }
    }
}

impl Drop for PreviewService {
    fn drop(&mut self) {
        self.stop();
    }
}

fn ms(duration: Duration) -> f64 {
    duration.as_secs_f64() * 1000.0
}

fn clamp_target(time_secs: f64, duration: f64) -> f64 {
    if duration > 0.0 {
        time_secs.clamp(0.0, (duration - 0.05).max(0.0))
    } else {
        time_secs.max(0.0)
    }
}

fn update_stats(shared: &Shared, update: impl FnOnce(&mut StatsSnapshot)) {
    let mut stats = shared
        .stats
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    update(&mut stats);
}

fn update_cache_stats(shared: &Shared, cache: &FrameCache) {
    let cache_stats = cache.stats();
    update_stats(shared, |stats| {
        stats.cache_entries = cache_stats.entries;
        stats.cache_bytes = cache_stats.bytes;
        stats.cache_evictions = cache_stats.evictions;
    });
}

fn is_current_request(shared: &Shared, generation: u64, source: &MediaStamp) -> bool {
    let state = shared
        .state
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    state.active_request
        && state.current_token == generation
        && state.current_source.as_ref() == Some(source)
}

fn is_active_source(shared: &Shared, request: &Request) -> bool {
    let state = shared
        .state
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    state.active_request
        && request.generation > state.cancel_floor
        && state.current_source.as_ref() == Some(&request.key.media)
}

fn clear_latest(shared: &Shared) {
    let mut state = shared
        .state
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let had_latest = state.latest.take().is_some();
    drop(state);
    if had_latest {
        update_stats(shared, |stats| {
            stats.latest_generation = None;
        });
    }
}

fn deliver(
    shared: &Shared,
    request: &Request,
    result: Result<Arc<PreviewFrame>, String>,
    cache_hit: bool,
) -> bool {
    let mut state = shared
        .state
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let current = state.active_request
        && request.generation > state.cancel_floor
        && state.current_token >= request.generation
        && state.current_source.as_ref() == Some(&request.key.media);
    if !current {
        drop(state);
        update_stats(shared, |stats| {
            stats.stale_dropped += 1;
        });
        return false;
    }
    let is_error = result.is_err();
    let latency_ms = ms(request.created_at.elapsed());
    ptrace!(
        "deliver gen={} bucket={} cache_hit={cache_hit} ok={} latency_ms={latency_ms:.1}",
        request.generation,
        request.key.bucket_ms,
        !is_error
    );
    let delivery = Arc::new(Delivery {
        generation: request.generation,
        key: request.key.clone(),
        cache_hit,
        latency_ms,
        requested_at: request.created_at,
        result,
    });
    state.latest = Some(Arc::clone(&delivery));
    let subscribers: Vec<Arc<SubscriberSlot>> =
        state.subscribers.iter().filter_map(Weak::upgrade).collect();
    drop(state);
    update_stats(shared, |stats| {
        stats.delivered += 1;
        if is_error {
            stats.errors += 1;
        }
        stats.latest_generation = Some(request.generation);
    });
    shared.result_cv.notify_all();
    // Publish to event-loop subscribers without holding any service lock and
    // without waiting for them to consume the previous frame.
    for subscriber in subscribers {
        subscriber.publish(Arc::clone(&delivery));
    }
    (shared.wake)();
    true
}

fn schedule_prefetch(
    config: &PreviewConfig,
    key: &FrameKey,
    duration: f64,
    cache: &FrameCache,
    queue: &mut VecDeque<(FrameKey, f64)>,
    previous_bucket: Option<u64>,
) {
    if config.prefetch_radius == 0 || duration <= 0.0 {
        return;
    }
    let bucket = config.bucket_ms.max(1);
    // Travel-direction aware ordering: prefetch the side the cursor is moving
    // towards first, then the opposite side.
    let prefer_forward = previous_bucket.is_none_or(|previous| key.bucket_ms >= previous);
    let signs = if prefer_forward {
        [1i64, -1i64]
    } else {
        [-1i64, 1i64]
    };
    for step in 1..=config.prefetch_radius as u64 {
        for sign in signs {
            let neighbor = key.bucket_ms as i64 + sign * (step * bucket) as i64;
            if neighbor < 0 {
                continue;
            }
            let neighbor_ms = neighbor as u64;
            let target = neighbor_ms as f64 / 1000.0 + bucket as f64 / 2000.0;
            if target >= duration {
                continue;
            }
            let mut neighbor_key = key.clone();
            neighbor_key.bucket_ms = neighbor_ms;
            if cache.contains(&neighbor_key)
                || queue.iter().any(|(queued, _)| queued == &neighbor_key)
            {
                continue;
            }
            queue.push_back((neighbor_key, target));
        }
    }
    while queue.len() > 8 {
        queue.pop_back();
    }
}

fn close_producer(shared: &Shared, producer: &mut Box<dyn FrameProducer>, idle_release: bool) {
    if !producer.is_open() {
        return;
    }
    let started = Instant::now();
    producer.close();
    let elapsed = ms(started.elapsed());
    update_stats(shared, |stats| {
        stats.close_ops += 1;
        stats.last_close_ms = elapsed;
        if idle_release {
            stats.idle_releases += 1;
            stats.last_release_ms = elapsed;
        }
        stats.producer_open = false;
    });
}

fn reset_after_source_error(
    shared: &Shared,
    producer: &mut Box<dyn FrameProducer>,
    cache: &mut FrameCache,
    active_media: &mut Option<MediaStamp>,
    duration: &mut f64,
    prefetch: &mut VecDeque<(FrameKey, f64)>,
) {
    prefetch.clear();
    cache.clear();
    // Drop cached frame references before closing the producer so the
    // producer-owned D3D device can actually be destroyed.
    clear_latest(shared);
    update_cache_stats(shared, cache);
    close_producer(shared, producer, false);
    *active_media = None;
    *duration = 0.0;
    update_stats(shared, |stats| {
        stats.source_mismatches += 1;
    });
}

/// Adaptive spacing between hover decodes. The first miss after idle has no
/// previous grab and starts at once; later misses are separated by twice the
/// measured grab time, bounded between `debounce_ms` (at least 100 ms) and
/// 250 ms. Slower codecs therefore reduce the update rate automatically while
/// fast decodes still coalesce cursor bursts instead of decoding every event.
fn hover_pacing_interval(config: &PreviewConfig, last_grab_ms: f64) -> Duration {
    let floor = (config.debounce_ms as f64).max(100.0);
    let ceiling = floor.max(250.0);
    let ms = (last_grab_ms * 2.0).clamp(floor, ceiling);
    Duration::from_secs_f64(ms / 1000.0)
}

struct ProcessingGuard {
    shared: Arc<Shared>,
}

impl Drop for ProcessingGuard {
    fn drop(&mut self) {
        let mut state = self
            .shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        // Only clear if another request was not started concurrently (the
        // worker is the only writer of `processing`, so this is always safe).
        state.processing = false;
    }
}

fn worker_loop(mut producer: Box<dyn FrameProducer>, shared: Arc<Shared>) {
    let config = shared.config.clone();
    let mut cache = FrameCache::new(config.cache_entries, config.cache_bytes);
    let mut active_media: Option<MediaStamp> = None;
    let mut duration = 0.0f64;
    let mut prefetch: VecDeque<(FrameKey, f64)> = VecDeque::new();
    let mut last_activity = Instant::now();
    let mut last_foreground: Option<Instant> = None;
    let mut last_request_seen: Option<Instant> = None;
    let mut last_bucket: Option<u64> = None;
    let mut last_grab_started: Option<Instant> = None;
    let mut last_grab_ms = 0.0f64;

    'worker: loop {
        if shared.shutdown.load(Ordering::Acquire) {
            break;
        }

        // 1. Explicit reset/recovery control is handled even when idle and
        // before any newer request is allowed to touch the old producer.
        let reset_requested = {
            let mut state = shared
                .state
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            if state.reset_requested {
                state.reset_requested = false;
                true
            } else {
                false
            }
        };
        if reset_requested {
            prefetch.clear();
            cache.clear();
            clear_latest(&shared);
            update_cache_stats(&shared, &cache);
            close_producer(&shared, &mut producer, false);
            active_media = None;
            duration = 0.0;
            last_foreground = None;
            last_bucket = None;
            last_grab_started = None;
            last_grab_ms = 0.0;
            last_activity = Instant::now();
            continue;
        }

        // 2. Latest-wins pending request.
        let pending = {
            let mut state = shared
                .state
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            state
                .pending
                .take()
                .map(|request| (request, shared.cancel.load(Ordering::Acquire)))
        };
        if let Some((mut request, token)) = pending {
            {
                let mut state = shared
                    .state
                    .lock()
                    .unwrap_or_else(|error| error.into_inner());
                state.processing = true;
            }
            let _processing_guard = ProcessingGuard {
                shared: Arc::clone(&shared),
            };
            last_activity = Instant::now();
            last_request_seen = Some(Instant::now());
            prefetch.clear();

            // Media switch: drop old frames and close the old producer first.
            if active_media.as_ref() != Some(&request.key.media) {
                cache.clear();
                clear_latest(&shared);
                update_cache_stats(&shared, &cache);
                close_producer(&shared, &mut producer, false);
                if active_media.is_some() {
                    update_stats(&shared, |stats| {
                        stats.media_switches += 1;
                    });
                }
                active_media = Some(request.key.media.clone());
                duration = 0.0;
                last_foreground = None;
                last_bucket = None;
                last_grab_started = None;
                last_grab_ms = 0.0;
            }

            // Producer identity must match the requested source.
            if producer.is_open() {
                let info_matches = producer
                    .info()
                    .is_some_and(|info| Path::new(&info.path) == request.key.media.resolved_path());
                if !info_matches {
                    cache.clear();
                    clear_latest(&shared);
                    update_cache_stats(&shared, &cache);
                    close_producer(&shared, &mut producer, false);
                    duration = 0.0;
                    update_stats(&shared, |stats| {
                        stats.source_mismatches += 1;
                    });
                }
            }

            // The file may have been replaced while the request waited.
            if config.verify_source
                && let Err(error) = request.key.media.revalidate()
            {
                reset_after_source_error(
                    &shared,
                    &mut producer,
                    &mut cache,
                    &mut active_media,
                    &mut duration,
                    &mut prefetch,
                );
                if is_current_request(&shared, request.generation, &request.key.media) {
                    deliver(&shared, &request, Err(error.to_string()), false);
                } else {
                    update_stats(&shared, |stats| {
                        stats.stale_dropped += 1;
                    });
                }
                continue;
            }

            // Cache hits never debounce: they cost no GPU work.
            if active_media.as_ref() == Some(&request.key.media)
                && let Some(frame) = cache.get(&request.key)
            {
                if deliver(&shared, &request, Ok(Arc::clone(&frame)), true) {
                    update_stats(&shared, |stats| {
                        stats.cache_hits += 1;
                    });
                    last_foreground = Some(Instant::now());
                    last_activity = Instant::now();
                    last_request_seen = Some(Instant::now());
                    schedule_prefetch(
                        &config,
                        &request.key,
                        duration,
                        &cache,
                        &mut prefetch,
                        last_bucket,
                    );
                    last_bucket = Some(request.key.bucket_ms);
                }
                continue;
            }

            update_stats(&shared, |stats| {
                stats.cache_misses += 1;
            });

            // Adaptive hover pacing: the first miss after idle starts at once.
            // Repeated misses wait out the remainder of an interval derived
            // from the previous grab time while newer requests coalesce into
            // the pending slot. A new request wakes this wait so a cache hit
            // or a newer target is handled without waiting for the interval.
            if let Some(started_at) = last_grab_started {
                let deadline = started_at + hover_pacing_interval(&config, last_grab_ms);
                let mut paced = false;
                loop {
                    let now = Instant::now();
                    if now >= deadline {
                        break;
                    }
                    let state = shared
                        .state
                        .lock()
                        .unwrap_or_else(|error| error.into_inner());
                    if shared.shutdown.load(Ordering::Acquire) || state.reset_requested {
                        drop(state);
                        continue 'worker;
                    }
                    if state.pending.is_some() {
                        drop(state);
                        update_stats(&shared, |stats| {
                            stats.superseded_pending += 1;
                        });
                        continue 'worker;
                    }
                    if !state.active_request
                        || state.current_token != request.generation
                        || state.current_source.as_ref() != Some(&request.key.media)
                    {
                        drop(state);
                        continue 'worker;
                    }
                    paced = true;
                    let _ = shared
                        .request_cv
                        .wait_timeout(state, deadline - now)
                        .unwrap_or_else(|error| error.into_inner());
                }
                if paced {
                    update_stats(&shared, |stats| {
                        stats.debounced += 1;
                    });
                }
            }

            if !producer.is_open() {
                let started = Instant::now();
                if shared.cancel.load(Ordering::Acquire) != token {
                    update_stats(&shared, |stats| stats.cancelled_inflight += 1);
                    continue;
                }
                ptrace!("open start gen={}", request.generation);
                match producer.open_cancellable(
                    &request.key.media.resolved_path(),
                    token,
                    &shared.cancel,
                ) {
                    Ok(info) => {
                        // Source identity check on what the decoder actually opened.
                        if Path::new(&info.path) != request.key.media.resolved_path() {
                            cache.clear();
                            clear_latest(&shared);
                            update_cache_stats(&shared, &cache);
                            close_producer(&shared, &mut producer, false);
                            active_media = None;
                            duration = 0.0;
                            update_stats(&shared, |stats| {
                                stats.source_mismatches += 1;
                            });
                            let error = PreviewError::SourceChanged(format!(
                                "producer opened {} instead of {}",
                                info.path, request.key.media.path
                            ));
                            if is_current_request(&shared, request.generation, &request.key.media) {
                                deliver(&shared, &request, Err(error.to_string()), false);
                            } else {
                                update_stats(&shared, |stats| {
                                    stats.stale_dropped += 1;
                                });
                            }
                            continue;
                        }
                        duration = info.duration_secs;
                        update_stats(&shared, |stats| {
                            stats.cold_opens += 1;
                            stats.last_open_ms = ms(started.elapsed());
                            stats.producer_open = true;
                        });
                    }
                    Err(PreviewError::Cancelled) => {
                        ptrace!("open cancelled gen={}", request.generation);
                        update_stats(&shared, |stats| {
                            stats.cancelled_inflight += 1;
                        });
                        continue;
                    }
                    Err(error) => {
                        if matches!(error, PreviewError::Timeout(_)) {
                            ptrace!("open timeout gen={}", request.generation);
                            update_stats(&shared, |stats| stats.open_timeouts += 1);
                        }
                        if is_current_request(&shared, request.generation, &request.key.media) {
                            deliver(&shared, &request, Err(error.to_string()), false);
                        } else {
                            update_stats(&shared, |stats| {
                                stats.stale_dropped += 1;
                            });
                        }
                        continue;
                    }
                }
            }

            // The cursor may have moved during a slow open. Jump to the latest
            // pending target on the same source so the first decoded frame is
            // current instead of the start of the burst.
            let mut coalesced = false;
            let mut alternate_source = false;
            {
                let mut state = shared
                    .state
                    .lock()
                    .unwrap_or_else(|error| error.into_inner());
                if let Some(newer) = state.pending.take() {
                    if newer.key.media == request.key.media
                        && shared.cancel.load(Ordering::Acquire) == token
                    {
                        request = newer;
                        coalesced = true;
                    } else {
                        state.pending = Some(newer);
                        alternate_source = true;
                    }
                }
            }
            if coalesced {
                update_stats(&shared, |stats| {
                    stats.superseded_pending += 1;
                });
            }
            if alternate_source {
                continue;
            }

            if config.verify_source
                && let Err(error) = request.key.media.revalidate()
            {
                reset_after_source_error(
                    &shared,
                    &mut producer,
                    &mut cache,
                    &mut active_media,
                    &mut duration,
                    &mut prefetch,
                );
                if is_current_request(&shared, request.generation, &request.key.media) {
                    deliver(&shared, &request, Err(error.to_string()), false);
                } else {
                    update_stats(&shared, |stats| {
                        stats.stale_dropped += 1;
                    });
                }
                continue;
            }

            // Cancel/reset/supersede may have happened while open() was
            // blocking (~0.4-0.5 s); do not send an obsolete seek.
            if !is_current_request(&shared, request.generation, &request.key.media) {
                if !shared.shutdown.load(Ordering::Acquire) {
                    update_stats(&shared, |stats| {
                        stats.stale_dropped += 1;
                    });
                }
                continue;
            }

            let target = clamp_target(request.time_secs, duration);
            let grab_started = Instant::now();
            ptrace!(
                "grab start gen={} target={target:.3} mode={:?} burst={}",
                request.generation,
                request.key.mode,
                request.burst
            );
            match producer.grab(target, request.key.mode, token, &shared.cancel) {
                Ok(GrabOutcome::Cancelled) => {
                    ptrace!(
                        "grab cancelled gen={} elapsed_ms={:.1}",
                        request.generation,
                        ms(grab_started.elapsed())
                    );
                    update_stats(&shared, |stats| {
                        stats.cancelled_inflight += 1;
                    });
                    continue;
                }
                Ok(GrabOutcome::Frame(grabbed)) => {
                    last_grab_started = Some(grab_started);
                    last_grab_ms = ms(grab_started.elapsed());
                    if !is_active_source(&shared, &request) {
                        update_stats(&shared, |stats| {
                            stats.stale_dropped += 1;
                        });
                        continue;
                    }
                    if config.verify_source
                        && let Err(error) = request.key.media.revalidate()
                    {
                        reset_after_source_error(
                            &shared,
                            &mut producer,
                            &mut cache,
                            &mut active_media,
                            &mut duration,
                            &mut prefetch,
                        );
                        if is_current_request(&shared, request.generation, &request.key.media) {
                            deliver(&shared, &request, Err(error.to_string()), false);
                        } else {
                            update_stats(&shared, |stats| {
                                stats.stale_dropped += 1;
                            });
                        }
                        continue;
                    }
                    let frame = Arc::new(PreviewFrame {
                        key: request.key.clone(),
                        requested_secs: grabbed.requested_secs,
                        pts_secs: grabbed.pts_secs,
                        width: grabbed.width,
                        height: grabbed.height,
                        grab_ms: grabbed.grab_ms,
                        gpu: grabbed.gpu,
                    });
                    update_stats(&shared, |stats| {
                        stats.frames_rendered += 1;
                    });
                    cache.put(request.key.clone(), Arc::clone(&frame));
                    update_cache_stats(&shared, &cache);
                    if deliver(&shared, &request, Ok(frame), false) {
                        last_foreground = Some(Instant::now());
                        last_activity = Instant::now();
                        last_request_seen = Some(Instant::now());
                        schedule_prefetch(
                            &config,
                            &request.key,
                            duration,
                            &cache,
                            &mut prefetch,
                            last_bucket,
                        );
                        last_bucket = Some(request.key.bucket_ms);
                    }
                    continue;
                }
                Err(PreviewError::Cancelled) => {
                    update_stats(&shared, |stats| {
                        stats.cancelled_inflight += 1;
                    });
                    continue;
                }
                Err(error) => {
                    if matches!(error, PreviewError::Timeout(_)) {
                        ptrace!("grab timeout gen={}", request.generation);
                        update_stats(&shared, |stats| stats.grab_timeouts += 1);
                    }
                    last_grab_started = Some(grab_started);
                    last_grab_ms = ms(grab_started.elapsed());
                    if is_current_request(&shared, request.generation, &request.key.media) {
                        deliver(&shared, &request, Err(error.to_string()), false);
                    } else {
                        update_stats(&shared, |stats| {
                            stats.stale_dropped += 1;
                        });
                    }
                    continue;
                }
            }
        }

        // 3. Prefetch neighbors. Adaptive mode waits until the pointer has
        // been idle so prefetch never steals GPU from active hover.
        if !prefetch.is_empty() {
            let Some(media) = active_media.as_ref() else {
                prefetch.clear();
                continue;
            };
            let producer_open = producer.is_open();
            if !producer_open {
                prefetch.clear();
            } else if config.adaptive_prefetch
                && last_request_seen.is_some_and(|seen| seen.elapsed() < config.prefetch_idle())
            {
                // Gated; wait timeout below wakes up when the idle window ends.
            } else if let Some((key, target)) = prefetch.pop_front() {
                if &key.media != media || cache.contains(&key) {
                    continue;
                }
                let token = {
                    let mut state = shared
                        .state
                        .lock()
                        .unwrap_or_else(|error| error.into_inner());
                    if state.pending.is_none()
                        && state.active_request
                        && state.current_source.as_ref() == Some(&key.media)
                    {
                        state.prefetching = true;
                        Some(shared.cancel.load(Ordering::Acquire))
                    } else {
                        None
                    }
                };
                let Some(token) = token else {
                    prefetch.clear();
                    continue;
                };
                ptrace!("prefetch start bucket={}", key.bucket_ms);
                let target = clamp_target(target, duration);
                let outcome = producer.grab(target, key.mode, token, &shared.cancel);
                {
                    let mut state = shared
                        .state
                        .lock()
                        .unwrap_or_else(|error| error.into_inner());
                    state.prefetching = false;
                }
                match outcome {
                    Ok(GrabOutcome::Cancelled) | Err(PreviewError::Cancelled) => {
                        ptrace!("prefetch cancelled bucket={}", key.bucket_ms);
                        update_stats(&shared, |stats| {
                            stats.cancelled_inflight += 1;
                        });
                        prefetch.clear();
                        continue;
                    }
                    Ok(GrabOutcome::Frame(grabbed)) => {
                        let still_current = {
                            let state = shared
                                .state
                                .lock()
                                .unwrap_or_else(|error| error.into_inner());
                            state.active_request
                                && state.current_source.as_ref() == Some(&key.media)
                                && shared.cancel.load(Ordering::Acquire) == token
                        };
                        if !still_current {
                            update_stats(&shared, |stats| {
                                stats.stale_dropped += 1;
                            });
                            prefetch.clear();
                            continue;
                        }
                        if config.verify_source && key.media.revalidate().is_err() {
                            prefetch.clear();
                            continue;
                        }
                        let frame = Arc::new(PreviewFrame {
                            key: key.clone(),
                            requested_secs: grabbed.requested_secs,
                            pts_secs: grabbed.pts_secs,
                            width: grabbed.width,
                            height: grabbed.height,
                            grab_ms: grabbed.grab_ms,
                            gpu: grabbed.gpu,
                        });
                        if active_media.as_ref() == Some(&key.media) {
                            cache.put(key, frame);
                            update_cache_stats(&shared, &cache);
                        }
                        update_stats(&shared, |stats| {
                            stats.prefetched += 1;
                            if let Some(foreground) = last_foreground {
                                if stats.prefetch_samples_ms.len() >= 128 {
                                    stats.prefetch_samples_ms.remove(0);
                                }
                                stats.prefetch_samples_ms.push(ms(foreground.elapsed()));
                            }
                        });
                        last_activity = Instant::now();
                        continue;
                    }
                    Err(error) => {
                        if matches!(error, PreviewError::Timeout(_)) {
                            ptrace!("prefetch timeout bucket={}", key.bucket_ms);
                            update_stats(&shared, |stats| stats.prefetch_timeouts += 1);
                        }
                        update_stats(&shared, |stats| {
                            stats.prefetch_errors += 1;
                        });
                        prefetch.clear();
                        continue;
                    }
                }
            }
        }

        // 4. Idle release: drop worker-held frames BEFORE closing the producer
        // so the per-producer D3D11 device and textures are actually freed.
        let no_pending = {
            let state = shared
                .state
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            state.pending.is_none() && !state.reset_requested
        };
        if producer.is_open() && no_pending && last_activity.elapsed() >= config.idle_release() {
            if config.clear_cache_on_release {
                cache.clear();
            }
            clear_latest(&shared);
            update_cache_stats(&shared, &cache);
            close_producer(&shared, &mut producer, true);
            prefetch.clear();
            last_foreground = None;
            last_bucket = None;
            last_grab_started = None;
            last_grab_ms = 0.0;
            {
                let mut state = shared
                    .state
                    .lock()
                    .unwrap_or_else(|error| error.into_inner());
                if state.pending.is_none() {
                    state.last_request_at = None;
                }
            }
            last_activity = Instant::now();
            continue;
        }

        // 5. Sleep until the next request, reset, prefetch gate or idle deadline.
        let mut timeout = Duration::from_secs(3600);
        if producer.is_open() {
            let idle_remaining = config
                .idle_release()
                .saturating_sub(last_activity.elapsed())
                .max(Duration::from_millis(1));
            timeout = timeout.min(idle_remaining);
        }
        if !prefetch.is_empty() && producer.is_open() && config.adaptive_prefetch {
            if let Some(seen) = last_request_seen {
                let remaining = (seen + config.prefetch_idle())
                    .saturating_duration_since(Instant::now())
                    .max(Duration::from_millis(1));
                timeout = timeout.min(remaining);
            }
        }
        let state = shared
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let has_work = state.pending.is_some() || state.reset_requested;
        if !has_work && !shared.shutdown.load(Ordering::Acquire) {
            let _ = shared.request_cv.wait_timeout(state, timeout);
        }
    }

    cache.clear();
    clear_latest(&shared);
    update_cache_stats(&shared, &cache);
    close_producer(&shared, &mut producer, false);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::preview::media::SeekMode;
    use crate::preview::producer::{GrabbedFrame, MediaInfo};
    use std::sync::atomic::AtomicUsize;

    #[derive(Default)]
    struct FakeCounters {
        grabs: AtomicUsize,
    }

    struct FakeProducer {
        info: Option<MediaInfo>,
        open_delay: Duration,
        grab_delay: Duration,
        counters: Arc<FakeCounters>,
    }

    impl FakeProducer {
        fn new(open_delay: Duration, grab_delay: Duration) -> (Self, Arc<FakeCounters>) {
            let counters = Arc::new(FakeCounters::default());
            (
                Self {
                    info: None,
                    open_delay,
                    grab_delay,
                    counters: Arc::clone(&counters),
                },
                counters,
            )
        }

        fn open_now(&mut self, path: &Path) -> Result<MediaInfo, PreviewError> {
            let resolved = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
            let info = MediaInfo {
                path: resolved.to_string_lossy().into_owned(),
                duration_secs: 120.0,
                fps: 24.0,
                source_width: 1920,
                source_height: 1080,
                preview_width: 64,
                preview_height: 36,
                hwdec_current: "fake".into(),
                video_codec: "fake".into(),
            };
            self.info = Some(info.clone());
            Ok(info)
        }
    }

    impl FrameProducer for FakeProducer {
        fn open(&mut self, path: &Path) -> Result<MediaInfo, PreviewError> {
            self.open_now(path)
        }

        fn open_cancellable(
            &mut self,
            path: &Path,
            token: u64,
            cancel: &CancelFlag,
        ) -> Result<MediaInfo, PreviewError> {
            let started = Instant::now();
            while started.elapsed() < self.open_delay {
                if cancel.load(Ordering::Relaxed) != token {
                    return Err(PreviewError::Cancelled);
                }
                thread::sleep(Duration::from_millis(1));
            }
            if cancel.load(Ordering::Relaxed) != token {
                return Err(PreviewError::Cancelled);
            }
            self.open_now(path)
        }

        fn info(&self) -> Option<&MediaInfo> {
            self.info.as_ref()
        }

        fn grab(
            &mut self,
            target_secs: f64,
            mode: SeekMode,
            generation: u64,
            cancel: &CancelFlag,
        ) -> Result<GrabOutcome, PreviewError> {
            let _ = mode;
            let started = Instant::now();
            self.counters.grabs.fetch_add(1, Ordering::Relaxed);
            while started.elapsed() < self.grab_delay {
                if cancel.load(Ordering::Relaxed) != generation {
                    return Ok(GrabOutcome::Cancelled);
                }
                thread::sleep(Duration::from_millis(1));
            }
            if cancel.load(Ordering::Relaxed) != generation {
                return Ok(GrabOutcome::Cancelled);
            }
            Ok(GrabOutcome::Frame(GrabbedFrame {
                requested_secs: target_secs,
                pts_secs: Some(target_secs),
                width: 64,
                height: 36,
                grab_ms: ms(started.elapsed()),
                gpu: None,
            }))
        }

        fn close(&mut self) {
            self.info = None;
        }

        fn is_open(&self) -> bool {
            self.info.is_some()
        }
    }

    fn config() -> PreviewConfig {
        let mut config = PreviewConfig::for_dll(std::path::PathBuf::from("fake.dll"));
        config.verify_source = false;
        config.prefetch_radius = 0;
        config.idle_release_ms = 60_000;
        config
    }

    fn temp_file(tag: &str, bytes: &[u8]) -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!(
            "iluha-preview-test-{}-{tag}.mkv",
            std::process::id()
        ));
        std::fs::write(&path, bytes).unwrap();
        path
    }

    fn service_with(
        config: PreviewConfig,
        open_delay: Duration,
        grab_delay: Duration,
    ) -> (PreviewService, Arc<FakeCounters>) {
        let (producer, counters) = FakeProducer::new(open_delay, grab_delay);
        (
            PreviewService::with_producer(config, Box::new(producer)).unwrap(),
            counters,
        )
    }

    #[test]
    fn sweep_delivers_during_motion_coalesces_and_cache_hit_is_immediate() {
        let file = temp_file("sweep", b"sweep");
        let stamp = MediaStamp::from_path(&file).unwrap();
        let (service, counters) = service_with(config(), Duration::ZERO, Duration::from_millis(25));
        let mut last_generation = 0;
        for index in 0..80 {
            last_generation = service
                .request_stamped(stamp.clone(), 1.0 + f64::from(index) * 5.0)
                .unwrap();
            thread::sleep(Duration::from_millis(2));
        }
        let during_sweep = service.stats().delivered;
        assert!(
            during_sweep >= 1,
            "expected a thumbnail during continuous sweep, delivered {during_sweep}"
        );
        let delivery = service
            .wait_for(last_generation, Duration::from_secs(2))
            .unwrap();
        assert!(delivery.result.is_ok());
        let grabs = counters.grabs.load(Ordering::Relaxed);
        assert!(
            grabs < 20,
            "expected coalesced decodes, got {grabs} for 80 requests"
        );

        let cached_target = delivery.key.time_secs() + 0.5;
        let started = Instant::now();
        let generation = service
            .request_stamped(stamp.clone(), cached_target)
            .unwrap();
        let hit = service
            .wait_for(generation, Duration::from_secs(1))
            .unwrap();
        assert!(hit.cache_hit, "expected a cache hit for {cached_target}");
        assert!(
            started.elapsed() < Duration::from_millis(80),
            "cache hit waited {:?}",
            started.elapsed()
        );
        drop(service);
        let _ = std::fs::remove_file(file);
    }

    #[test]
    fn cancel_interrupts_inflight_open_and_next_request_recovers() {
        let file = temp_file("open-cancel", b"open");
        let stamp = MediaStamp::from_path(&file).unwrap();
        let (service, _) = service_with(
            config(),
            Duration::from_millis(250),
            Duration::from_millis(5),
        );
        service.request_stamped(stamp.clone(), 4.0).unwrap();
        thread::sleep(Duration::from_millis(40));
        let cancel_started = Instant::now();
        service.cancel();
        let deadline = Instant::now() + Duration::from_millis(150);
        while Instant::now() < deadline && service.stats().cancelled_inflight == 0 {
            thread::sleep(Duration::from_millis(2));
        }
        assert!(
            service.stats().cancelled_inflight >= 1,
            "open was not interrupted"
        );
        assert!(cancel_started.elapsed() < Duration::from_millis(150));
        assert!(service.latest().is_none());

        let generation = service.request_stamped(stamp.clone(), 8.0).unwrap();
        let delivery = service
            .wait_for(generation, Duration::from_secs(2))
            .unwrap();
        assert!(delivery.result.is_ok());
        assert!(delivery.source() == &stamp);
        let stop_started = Instant::now();
        drop(service);
        assert!(stop_started.elapsed() < Duration::from_millis(500));
        let _ = std::fs::remove_file(file);
    }

    #[test]
    fn reset_switches_source_without_stale_delivery() {
        let first = temp_file("source-a", b"first");
        let second = temp_file("source-b", b"second-source");
        let stamp_a = MediaStamp::from_path(&first).unwrap();
        let stamp_b = MediaStamp::from_path(&second).unwrap();
        let (service, _) = service_with(config(), Duration::ZERO, Duration::from_millis(15));
        let generation = service.request_stamped(stamp_a.clone(), 3.0).unwrap();
        let delivery = service
            .wait_for(generation, Duration::from_secs(1))
            .unwrap();
        assert!(delivery.source() == &stamp_a);

        // A direct source change closes the old producer and reports a switch.
        let generation = service.request_stamped(stamp_b.clone(), 6.0).unwrap();
        let delivery = service
            .wait_for(generation, Duration::from_secs(1))
            .unwrap();
        assert!(delivery.source() == &stamp_b);
        assert!(delivery.matches(&stamp_b, generation));
        assert!(service.stats().media_switches >= 1);

        // An explicit reset clears the latest delivery and lets episode A load again.
        service.reset();
        assert!(service.latest().is_none());
        let generation = service.request_stamped(stamp_a.clone(), 4.0).unwrap();
        let delivery = service
            .wait_for(generation, Duration::from_secs(1))
            .unwrap();
        assert!(delivery.source() == &stamp_a);
        assert!(delivery.matches(&stamp_a, generation));
        assert!(service.stats().resets >= 1);
        drop(service);
        let _ = std::fs::remove_file(first);
        let _ = std::fs::remove_file(second);
    }

    #[test]
    fn cancel_drops_late_frame_and_hides_latest() {
        let file = temp_file("late", b"late");
        let stamp = MediaStamp::from_path(&file).unwrap();
        let (service, _) = service_with(config(), Duration::ZERO, Duration::from_millis(80));
        service.request_stamped(stamp.clone(), 2.0).unwrap();
        thread::sleep(Duration::from_millis(20));
        service.cancel();
        thread::sleep(Duration::from_millis(140));
        assert!(service.latest().is_none());
        assert_eq!(service.stats().delivered, 0);
        assert!(service.stats().cancelled_inflight >= 1);
        drop(service);
        let _ = std::fs::remove_file(file);
    }

    #[test]
    fn close_interrupts_long_grab_quickly() {
        let file = temp_file("close", b"close");
        let stamp = MediaStamp::from_path(&file).unwrap();
        let (service, counters) = service_with(config(), Duration::ZERO, Duration::from_secs(3));
        service.request_stamped(stamp.clone(), 9.0).unwrap();
        let deadline = Instant::now() + Duration::from_millis(500);
        while Instant::now() < deadline && counters.grabs.load(Ordering::Relaxed) == 0 {
            thread::sleep(Duration::from_millis(2));
        }
        assert!(counters.grabs.load(Ordering::Relaxed) >= 1);
        let started = Instant::now();
        drop(service);
        assert!(
            started.elapsed() < Duration::from_millis(500),
            "preview close waited {:?}",
            started.elapsed()
        );
        let _ = std::fs::remove_file(file);
    }
}
