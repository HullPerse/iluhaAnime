use super::media::SeekMode;
use super::producer::{Hwdec, ProducerConfig, Renderer};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PreviewConfig {
    pub producer: ProducerConfig,
    pub seek_mode: SeekMode,
    pub bucket_ms: u64,
    pub cache_entries: usize,
    pub cache_bytes: usize,
    pub prefetch_radius: usize,
    /// Trailing hover debounce applied only to repeated cache misses in a
    /// burst (pointer moving fast). First request after idle and cache hits
    /// are never delayed.
    pub debounce_ms: u64,
    /// Requests arriving closer than this to the previous request are treated
    /// as a hover burst and debounced.
    pub burst_window_ms: u64,
    /// Delay prefetching until the pointer has been quiet for `prefetch_idle_ms`.
    pub adaptive_prefetch: bool,
    pub prefetch_idle_ms: u64,
    /// Revalidate path/len/mtime identity before and after decoding a frame.
    pub verify_source: bool,
    pub idle_release_ms: u64,
    pub clear_cache_on_release: bool,
}

impl PreviewConfig {
    pub fn for_dll(dll: PathBuf) -> Self {
        Self {
            producer: ProducerConfig {
                dll_path: dll,
                hwdec: Hwdec::D3d11va,
                renderer: Renderer::GpuNext,
                max_width: 320,
                decode_threads: 2,
                timeout: Duration::from_secs(8),
            },
            seek_mode: SeekMode::Exact,
            bucket_ms: 1000,
            cache_entries: 32,
            cache_bytes: 16 * 1024 * 1024,
            prefetch_radius: 1,
            debounce_ms: 60,
            burst_window_ms: 120,
            adaptive_prefetch: true,
            prefetch_idle_ms: 120,
            verify_source: true,
            idle_release_ms: 10_000,
            clear_cache_on_release: true,
        }
    }

    pub fn idle_release(&self) -> Duration {
        Duration::from_millis(self.idle_release_ms)
    }

    pub fn burst_window(&self) -> Duration {
        Duration::from_millis(self.burst_window_ms)
    }

    pub fn debounce(&self) -> Duration {
        Duration::from_millis(self.debounce_ms)
    }

    pub fn prefetch_idle(&self) -> Duration {
        Duration::from_millis(self.prefetch_idle_ms)
    }
}
