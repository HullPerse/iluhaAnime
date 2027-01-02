use super::schema::initialize_schema;
use rusqlite::Connection;
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Manager;
use tokio::sync::Semaphore;
pub const DATABASE_FILE: &str = "app_data.sqlite3";
/// Upper bound for waiting on the shared write lock. Ordinary contention
/// resolves in milliseconds; anything beyond this means a pathological
/// holder (multi-minute VACUUM/optimize), and failing with a clear error
/// beats hanging the UI forever.
pub const APP_DATA_WRITE_TIMEOUT: Duration = Duration::from_secs(30);
pub const MAX_PAYLOAD_BYTES: usize = 8 * 1024 * 1024;
pub const CURRENT_SCHEMA_VERSION: i64 = 56;
pub fn now_seconds() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}
pub fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("app data dir: {error}"))?;
    Ok(directory.join(DATABASE_FILE))
}
pub fn open_database(app: &tauri::AppHandle) -> Result<Connection, String> {
    let path = database_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("create app database dir: {error}"))?;
    }
    let connection =
        Connection::open(&path).map_err(|error| format!("open app database: {error}"))?;
    let version = connection
        .pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0))
        .map_err(|error| format!("read app database version: {error}"))?;
    if version < CURRENT_SCHEMA_VERSION && path.is_file() {
        let backup = PathBuf::from(format!("{}.bak", path.to_string_lossy()));
        if !backup.exists() {
            connection
                .execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")
                .map_err(|error| format!("checkpoint app database before backup: {error}"))?;
            fs::copy(&path, &backup)
                .map_err(|error| format!("backup app database before migration: {error}"))?;
        }
    }
    initialize_schema(&connection)?;
    Ok(connection)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseStatus {
    pub ok: bool,
    pub version: Option<i64>,
    pub data_dir: String,
    pub error: Option<String>,
}

#[tauri::command]
pub fn get_database_status(app: tauri::AppHandle) -> Result<DatabaseStatus, String> {
    let data_dir = database_path(&app)?
        .parent()
        .map_or_default(|parent| parent.to_string_lossy().into_owned());
    let opened = open_database(&app).and_then(|connection| {
        connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(|error| format!("read app database version: {error}"))
    });
    match opened {
        Ok(version) => Ok(DatabaseStatus {
            ok: true,
            version: Some(version),
            data_dir,
            error: None,
        }),
        Err(error) => Ok(DatabaseStatus {
            ok: false,
            version: None,
            data_dir,
            error: Some(error),
        }),
    }
}

static APP_DATA_WRITE_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
const APP_DATA_BUSY_ERROR: &str = "app database is busy: another operation holds the write lock";
const APP_DATA_CANCELLED_ERROR: &str = "app database task was cancelled";
const MAX_APP_DATA_READ_TASKS: usize = 4;

// Async write callers queue on this fair gate before spawning a blocking task.
// Only one blocking thread can wait on the sync write lock for async work, and
// cancelled/timeout callers waiting for the gate never touch the blocking pool.
static APP_DATA_WRITE_GATE: LazyLock<Arc<Semaphore>> =
    LazyLock::new(|| Arc::new(Semaphore::new(1)));
static APP_DATA_READ_GATE: LazyLock<Arc<Semaphore>> =
    LazyLock::new(|| Arc::new(Semaphore::new(MAX_APP_DATA_READ_TASKS)));

const WAITING: u8 = 0;
const RUNNING: u8 = 1;
const CANCELLED: u8 = 2;

struct CancelOnDrop(Arc<AtomicU8>);

impl CancelOnDrop {
    fn cancel(&self) -> bool {
        self.0
            .compare_exchange(WAITING, CANCELLED, Ordering::AcqRel, Ordering::Acquire)
            .is_ok()
    }
}

impl Drop for CancelOnDrop {
    fn drop(&mut self) {
        self.cancel();
    }
}

fn start_db_task(state: &AtomicU8) -> Result<(), String> {
    state
        .compare_exchange(WAITING, RUNNING, Ordering::AcqRel, Ordering::Acquire)
        .map(|_| ())
        .map_err(|_| APP_DATA_CANCELLED_ERROR.to_string())
}

/// Serializes all writers to the shared `app_data.sqlite3` file.
///
/// Every Tauri command opens its own SQLite connection while SQLite allows
/// only a single writer per file. Overlapping write transactions (index
/// rebuild vs. prune vs. FTS optimize vs. watch saves) used to surface as
/// `upsert unified index: database is locked` once the loser exhausted its
/// 5 s busy timeout. Holding this guard for the whole write section turns
/// the race into orderly waiting instead.
///
/// The wait is bounded by `timeout`: on expiry this returns an error instead
/// of hanging the caller forever behind a pathological holder.
///
/// The guard must wrap synchronous database sections only and never be held
/// across `.await`: it is a plain blocking mutex, not an async one.
pub fn lock_app_data_write_timeout(timeout: Duration) -> Result<MutexGuard<'static, ()>, String> {
    lock_app_data_write_timeout_inner(Instant::now() + timeout, None)
}

fn lock_app_data_write_timeout_inner(
    deadline: Instant,
    task_state: Option<&AtomicU8>,
) -> Result<MutexGuard<'static, ()>, String> {
    let mutex = APP_DATA_WRITE_LOCK.get_or_init(|| Mutex::new(()));
    loop {
        if task_state.is_some_and(|state| state.load(Ordering::Acquire) == CANCELLED) {
            return Err(APP_DATA_CANCELLED_ERROR.to_string());
        }
        match mutex.try_lock() {
            Ok(guard) => return Ok(guard),
            Err(std::sync::TryLockError::Poisoned(poisoned)) => {
                tracing::warn!("app data write lock was poisoned; recovering");
                return Ok(poisoned.into_inner());
            }
            Err(std::sync::TryLockError::WouldBlock) => {
                if Instant::now() >= deadline {
                    return Err(APP_DATA_BUSY_ERROR.to_string());
                }
                std::thread::sleep(Duration::from_millis(5));
            }
        }
    }
}

/// Runs a blocking app-data write section on the blocking pool.
///
/// The shared write lock is acquired inside the blocking closure and dropped
/// before it returns, so `try_lock` plus `thread::sleep` never runs on a Tokio
/// worker and the lock is never held across `.await`. Async waiters queue on a
/// one-permit gate instead of occupying blocking-pool threads, and a dropped
/// or timed-out caller cancels a queued wait before it can mutate SQLite.
pub async fn run_app_data_write<T, F>(label: &'static str, operation: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    run_app_data_write_timeout(label, APP_DATA_WRITE_TIMEOUT, operation).await
}

async fn run_app_data_write_timeout<T, F>(
    label: &'static str,
    timeout: Duration,
    operation: F,
) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    let deadline = Instant::now() + timeout;
    let gate = Arc::clone(&APP_DATA_WRITE_GATE).acquire_owned();
    let permit = tokio::time::timeout_at(deadline.into(), gate)
        .await
        .map_err(|_| APP_DATA_BUSY_ERROR.to_string())?
        .map_err(|_| APP_DATA_BUSY_ERROR.to_string())?;
    let state = Arc::new(AtomicU8::new(WAITING));
    let cancel_guard = CancelOnDrop(Arc::clone(&state));
    let mut task = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        let _write = lock_app_data_write_timeout_inner(deadline, Some(&state))?;
        if Instant::now() >= deadline {
            return Err(APP_DATA_BUSY_ERROR.to_string());
        }
        start_db_task(&state)?;
        operation()
    });
    let result = match tokio::time::timeout_at(deadline.into(), &mut task).await {
        Ok(result) => result,
        Err(_) if cancel_guard.cancel() => {
            task.abort();
            return Err(APP_DATA_BUSY_ERROR.to_string());
        }
        // The operation claimed the start before expiry. Wait for its result.
        Err(_) => task.await,
    };
    result.map_err(|error| format!("{label} task failed: {error}"))?
}

/// Runs a read-only app-data section on the blocking pool without the write
/// lock. Keeps short-lived SQLite connections and queries off async workers
/// while bounding the number of concurrent read jobs queued on the pool.
pub async fn run_app_data_read<T, F>(label: &'static str, operation: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    let permit = Arc::clone(&APP_DATA_READ_GATE)
        .acquire_owned()
        .await
        .map_err(|_| format!("{label} read gate closed"))?;
    let state = Arc::new(AtomicU8::new(WAITING));
    let _cancel_guard = CancelOnDrop(Arc::clone(&state));
    let task = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        start_db_task(&state)?;
        operation()
    });
    task.await
        .map_err(|error| format!("{label} task failed: {error}"))?
}

/// Deletes the app database and its sidecar files. Returns `false` when none existed.
pub fn remove_database(app: &tauri::AppHandle) -> Result<bool, String> {
    let path = database_path(app)?;
    let mut removed = false;
    for suffix in ["", "-wal", "-shm"] {
        let candidate = if suffix.is_empty() {
            path.clone()
        } else {
            PathBuf::from(format!("{}{}", path.to_string_lossy(), suffix))
        };
        match fs::remove_file(candidate) {
            Ok(()) => removed = true,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("remove app database: {error}")),
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicBool;

    fn temp_db_path(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "iluha-db-{label}-{}-{}.sqlite3",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ))
    }

    fn remove_db_fixture(path: &std::path::Path) {
        for suffix in ["", "-wal", "-shm"] {
            let _ = fs::remove_file(format!("{}{suffix}", path.to_string_lossy()));
        }
    }

    #[test]
    fn database_status_serializes_camel_case_fields() {
        let status = DatabaseStatus {
            ok: true,
            version: Some(CURRENT_SCHEMA_VERSION),
            data_dir: "C:/data".into(),
            error: None,
        };
        let value = serde_json::to_value(&status).expect("serialize status");
        assert_eq!(value["dataDir"], "C:/data");
        assert!(
            value.get("data_dir").is_none(),
            "snake_case key leaked: {value}"
        );
        assert_eq!(value["ok"], true);
    }

    #[test]
    fn write_lock_timeout_fails_fast_when_held() {
        let _held = lock_app_data_write_timeout(Duration::from_secs(5)).expect("acquire guard");
        let contested =
            std::thread::spawn(|| lock_app_data_write_timeout(Duration::from_millis(50)).map(drop));
        let error = contested
            .join()
            .expect("probe thread")
            .expect_err("must time out");
        assert!(error.contains("busy"), "unexpected error: {error}");
    }

    #[test]
    fn write_lock_timeout_succeeds_once_released() {
        let (started_tx, started_rx) = std::sync::mpsc::channel::<()>();
        let holder = std::thread::spawn(move || {
            let _held = lock_app_data_write_timeout(Duration::from_secs(5)).expect("acquire guard");
            started_tx.send(()).expect("signal holder started");
            std::thread::sleep(Duration::from_millis(150));
        });
        started_rx.recv().expect("holder started");
        let _acquired =
            lock_app_data_write_timeout(Duration::from_secs(5)).expect("acquires after release");
        holder.join().expect("holder thread");
    }

    #[test]
    #[ignore = "manual concurrent write latency probe"]
    fn probe_async_lock_delay() {
        use std::sync::mpsc;
        const WORKERS: usize = 4;
        const WAITERS: usize = 8;
        const HOLD_MS: u64 = 300;
        const RUNS: usize = 5;
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(WORKERS)
            .enable_all()
            .build()
            .expect("runtime");
        let mut ping_samples = Vec::new();
        for run in 0..RUNS {
            let path = std::env::temp_dir().join(format!(
                "iluha-db-probe-{}-{run}.sqlite3",
                std::process::id()
            ));
            let _ = fs::remove_file(&path);
            {
                let connection = Connection::open(&path).expect("open probe database");
                connection
                    .execute_batch(
                        "PRAGMA journal_mode=WAL;
                         CREATE TABLE writes (id INTEGER PRIMARY KEY AUTOINCREMENT, worker INTEGER NOT NULL);",
                    )
                    .expect("probe schema");
            }
            let (held_tx, held_rx) = mpsc::channel::<()>();
            let holder_path = path.clone();
            let holder = runtime.spawn_blocking(move || {
                let _write =
                    lock_app_data_write_timeout(APP_DATA_WRITE_TIMEOUT).expect("holder lock");
                let connection = Connection::open(&holder_path).expect("holder database");
                connection
                    .execute("INSERT INTO writes (worker) VALUES (-1)", [])
                    .expect("holder insert");
                held_tx.send(()).expect("signal held lock");
                std::thread::sleep(Duration::from_millis(HOLD_MS));
                drop(connection);
            });
            held_rx
                .recv_timeout(Duration::from_secs(5))
                .expect("holder acquired lock");
            let mode = std::env::var("ILUHA_DB_PROBE_MODE").unwrap_or_else(|_| "inline".into());
            let (started_tx, started_rx) = mpsc::channel::<usize>();
            let mut waiters = Vec::with_capacity(WAITERS);
            for worker in 0..WAITERS {
                let started = started_tx.clone();
                let db_path = path.clone();
                let mode = mode.clone();
                waiters.push(runtime.spawn(async move {
                    started.send(worker).expect("signal waiter started");
                    if mode == "blocking" {
                        run_app_data_write("probe", move || {
                            let connection =
                                Connection::open(&db_path).map_err(|error| error.to_string())?;
                            connection
                                .execute("INSERT INTO writes (worker) VALUES (?1)", [worker as i64])
                                .map_err(|error| error.to_string())?;
                            Ok(())
                        })
                        .await
                    } else {
                        let _write = lock_app_data_write_timeout(APP_DATA_WRITE_TIMEOUT)?;
                        let connection =
                            Connection::open(&db_path).map_err(|error| error.to_string())?;
                        connection
                            .execute("INSERT INTO writes (worker) VALUES (?1)", [worker as i64])
                            .map_err(|error| error.to_string())?;
                        Ok(())
                    }
                }));
            }
            for _ in 0..WORKERS {
                started_rx
                    .recv_timeout(Duration::from_secs(5))
                    .expect("waiter started");
            }
            let (ping_tx, ping_rx) = mpsc::channel::<u128>();
            let spawned_at = Instant::now();
            runtime.spawn(async move {
                tokio::time::sleep(Duration::from_millis(20)).await;
                let _ = ping_tx.send(spawned_at.elapsed().as_millis());
            });
            let ping_ms = ping_rx
                .recv_timeout(Duration::from_secs(5))
                .expect("ping completed");
            runtime.block_on(holder).expect("holder join");
            for waiter in waiters {
                runtime
                    .block_on(waiter)
                    .expect("waiter join")
                    .expect("waiter write");
            }
            let connection = Connection::open(&path).expect("verify database");
            let rows: i64 = connection
                .query_row("SELECT COUNT(*) FROM writes", [], |row| row.get(0))
                .expect("count probe rows");
            assert_eq!(rows as usize, WAITERS + 1);
            drop(connection);
            for suffix in ["", "-wal", "-shm"] {
                let _ = fs::remove_file(format!("{}{suffix}", path.to_string_lossy()));
            }
            ping_samples.push(ping_ms);
        }
        ping_samples.sort_unstable();
        let median = ping_samples[ping_samples.len() / 2];
        let mode = std::env::var("ILUHA_DB_PROBE_MODE").unwrap_or_else(|_| "inline".into());
        println!(
            "db_lock_probe mode={mode} workers={WORKERS} waiters={WAITERS} hold_ms={HOLD_MS} ping_sleep_ms=20 samples_ms={ping_samples:?} median_ms={median}"
        );
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn async_write_tasks_do_not_starve_runtime_workers() {
        let (held_tx, held_rx) = std::sync::mpsc::channel::<()>();
        let holder = std::thread::spawn(move || {
            let _held = lock_app_data_write_timeout(Duration::from_secs(5)).expect("holder lock");
            held_tx.send(()).expect("signal held lock");
            std::thread::sleep(Duration::from_millis(250));
        });
        held_rx.recv().expect("holder acquired lock");
        let mut waiters = Vec::new();
        for _ in 0..4 {
            waiters.push(tokio::spawn(run_app_data_write("probe", || {
                Ok::<(), String>(())
            })));
        }
        let started = Instant::now();
        tokio::time::sleep(Duration::from_millis(30)).await;
        let ping_ms = started.elapsed().as_millis();
        assert!(ping_ms < 150, "runtime worker stayed blocked: {ping_ms} ms");
        for waiter in waiters {
            waiter.await.expect("waiter task").expect("waiter result");
        }
        holder.join().expect("holder thread");
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn concurrent_write_tasks_serialize_sqlite_transactions() {
        let path = std::env::temp_dir().join(format!(
            "iluha-db-writes-{}-{}.sqlite3",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        {
            let connection = Connection::open(&path).expect("open test database");
            connection
                .execute_batch(
                    "PRAGMA journal_mode=WAL;
                     CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, worker INTEGER NOT NULL);",
                )
                .expect("create test schema");
        }
        let mut tasks = Vec::new();
        for worker in 0..8_i64 {
            let db_path = path.clone();
            tasks.push(tokio::spawn(run_app_data_write(
                "concurrent write",
                move || {
                    let mut connection =
                        Connection::open(&db_path).map_err(|error| error.to_string())?;
                    let transaction = connection
                        .transaction()
                        .map_err(|error| error.to_string())?;
                    for value in [worker, worker + 100] {
                        transaction
                            .execute("INSERT INTO events (worker) VALUES (?1)", [value])
                            .map_err(|error| error.to_string())?;
                    }
                    transaction.commit().map_err(|error| error.to_string())?;
                    Ok(())
                },
            )));
        }
        for task in tasks {
            task.await
                .expect("write task join")
                .expect("write transaction");
        }
        let connection = Connection::open(&path).expect("open verify database");
        let rows: i64 = connection
            .query_row("SELECT COUNT(*) FROM events", [], |row| row.get(0))
            .expect("count rows");
        assert_eq!(rows, 16);
        drop(connection);
        for suffix in ["", "-wal", "-shm"] {
            let _ = fs::remove_file(format!("{}{suffix}", path.to_string_lossy()));
        }
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn write_task_propagates_errors_and_releases_lock() {
        let error =
            run_app_data_write::<(), _>("error probe", || Err("intentional failure".into()))
                .await
                .expect_err("must propagate closure error");
        assert_eq!(error, "intentional failure");
        let guard =
            lock_app_data_write_timeout(Duration::from_secs(5)).expect("lock released after error");
        drop(guard);
        let join_error = run_app_data_write::<(), _>("panic probe", || panic!("intentional panic"))
            .await
            .expect_err("must map join error");
        assert!(
            join_error.contains("panic probe task failed"),
            "unexpected join error: {join_error}"
        );
        let guard =
            lock_app_data_write_timeout(Duration::from_secs(5)).expect("lock released after panic");
        drop(guard);
    }

    #[test]
    fn blocking_write_waiters_do_not_starve_blocking_pool() {
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .max_blocking_threads(2)
            .enable_all()
            .build()
            .expect("runtime");
        let outcome = runtime.block_on(async {
            let (held_tx, held_rx) = std::sync::mpsc::channel::<()>();
            let (release_tx, release_rx) = std::sync::mpsc::channel::<()>();
            let holder = std::thread::spawn(move || {
                let _held =
                    lock_app_data_write_timeout(Duration::from_secs(5)).expect("holder lock");
                held_tx.send(()).expect("signal held lock");
                release_rx.recv().expect("release holder");
            });
            held_rx.recv().expect("holder acquired lock");
            let mut waiters = Vec::new();
            for _ in 0..6 {
                waiters.push(tokio::spawn(run_app_data_write("pool probe", || {
                    Ok::<(), String>(())
                })));
            }
            tokio::time::sleep(Duration::from_millis(80)).await;
            let unrelated = tokio::time::timeout(
                Duration::from_millis(400),
                tokio::task::spawn_blocking(|| 42_u32),
            )
            .await;
            release_tx.send(()).expect("release holder");
            for waiter in waiters {
                waiter.await.expect("waiter join").expect("waiter result");
            }
            tokio::task::spawn_blocking(move || holder.join())
                .await
                .expect("holder join task")
                .expect("holder thread");
            unrelated
        });
        runtime.block_on(async {
            let mut workers = Vec::new();
            for _ in 0..2 {
                let (started_tx, started_rx) = tokio::sync::oneshot::channel();
                let (release_tx, release_rx) = tokio::sync::oneshot::channel();
                let worker = tokio::task::spawn_blocking(move || {
                    started_tx.send(()).expect("worker started");
                    release_rx.blocking_recv().expect("release worker");
                });
                workers.push((release_tx, worker));
                started_rx.await.expect("worker ready");
            }
            let result = tokio::time::timeout(
                Duration::from_secs(1),
                run_app_data_write_timeout("saturated pool", Duration::from_millis(60), || {
                    panic!("timed out write reached its closure")
                }),
            )
            .await;
            for (release, worker) in workers {
                release.send(()).expect("release blocking worker");
                worker.await.expect("join blocking worker");
            }
            assert_eq!(
                result.expect("deadline must cover blocking pool queue"),
                Err::<(), _>(APP_DATA_BUSY_ERROR.to_string())
            );
        });
        runtime.shutdown_timeout(Duration::from_secs(1));
        let value = outcome
            .expect("write waiters occupied the whole blocking pool")
            .expect("unrelated blocking task join");
        assert_eq!(value, 42);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn aborted_write_task_does_not_execute_queued_mutation() {
        let (held_tx, held_rx) = std::sync::mpsc::channel::<()>();
        let (release_tx, release_rx) = std::sync::mpsc::channel::<()>();
        let holder = std::thread::spawn(move || {
            let _held = lock_app_data_write_timeout(Duration::from_secs(5)).expect("holder lock");
            held_tx.send(()).expect("signal held lock");
            release_rx.recv().expect("release holder");
        });
        held_rx.recv().expect("holder acquired lock");
        let executed = Arc::new(AtomicBool::new(false));
        let executed_flag = Arc::clone(&executed);
        let task = tokio::spawn(run_app_data_write("cancelled write", move || {
            executed_flag.store(true, Ordering::Release);
            Ok::<(), String>(())
        }));
        tokio::time::sleep(Duration::from_millis(80)).await;
        task.abort();
        let join_error = task.await.expect_err("task must be aborted");
        assert!(
            join_error.is_cancelled(),
            "unexpected join error: {join_error}"
        );
        tokio::time::sleep(Duration::from_millis(20)).await;
        release_tx.send(()).expect("release holder");
        tokio::time::sleep(Duration::from_millis(80)).await;
        let recovered = tokio::time::timeout(
            Duration::from_secs(2),
            run_app_data_write("recovery write", || Ok::<_, String>(7)),
        )
        .await
        .expect("write gate released")
        .expect("recovery write");
        assert_eq!(recovered, 7);
        assert!(
            !executed.load(Ordering::Acquire),
            "cancelled write reached its closure"
        );
        holder.join().expect("holder thread");
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn timed_out_write_task_does_not_execute_queued_mutation() {
        let (held_tx, held_rx) = std::sync::mpsc::channel::<()>();
        let (release_tx, release_rx) = std::sync::mpsc::channel::<()>();
        let holder = std::thread::spawn(move || {
            let _held = lock_app_data_write_timeout(Duration::from_secs(5)).expect("holder lock");
            held_tx.send(()).expect("signal held lock");
            release_rx.recv().expect("release holder");
        });
        held_rx.recv().expect("holder acquired lock");
        let executed = Arc::new(AtomicBool::new(false));
        let executed_flag = Arc::clone(&executed);
        let timed_out = tokio::time::timeout(
            Duration::from_millis(60),
            run_app_data_write("timed out write", move || {
                executed_flag.store(true, Ordering::Release);
                Ok::<(), String>(())
            }),
        )
        .await;
        assert!(timed_out.is_err(), "write must time out while lock is held");
        tokio::time::sleep(Duration::from_millis(20)).await;
        release_tx.send(()).expect("release holder");
        tokio::time::sleep(Duration::from_millis(80)).await;
        let recovered = tokio::time::timeout(
            Duration::from_secs(2),
            run_app_data_write("recovery write", || Ok::<_, String>(9)),
        )
        .await
        .expect("write gate released")
        .expect("recovery write");
        assert_eq!(recovered, 9);
        assert!(
            !executed.load(Ordering::Acquire),
            "timed out write reached its closure"
        );
        holder.join().expect("holder thread");
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn write_task_timeout_returns_busy_without_running_operation() {
        let (held_tx, held_rx) = std::sync::mpsc::channel::<()>();
        let (release_tx, release_rx) = std::sync::mpsc::channel::<()>();
        let holder = std::thread::spawn(move || {
            let _held = lock_app_data_write_timeout(Duration::from_secs(5)).expect("holder lock");
            held_tx.send(()).expect("signal held lock");
            release_rx.recv().expect("release holder");
        });
        held_rx.recv().expect("holder acquired lock");
        let executed = Arc::new(AtomicBool::new(false));
        let executed_flag = Arc::clone(&executed);
        let started = Instant::now();
        let error =
            run_app_data_write_timeout("short timeout", Duration::from_millis(60), move || {
                executed_flag.store(true, Ordering::Release);
                Ok::<(), String>(())
            })
            .await
            .expect_err("must fail with busy while lock is held");
        assert!(error.contains("busy"), "unexpected error: {error}");
        assert!(
            started.elapsed() < Duration::from_secs(2),
            "write timeout exceeded its bound: {:?}",
            started.elapsed()
        );
        release_tx.send(()).expect("release holder");
        tokio::time::sleep(Duration::from_millis(80)).await;
        assert!(
            !executed.load(Ordering::Acquire),
            "timed out write reached its closure"
        );
        let recovered = tokio::time::timeout(
            Duration::from_secs(2),
            run_app_data_write("recovery write", || Ok::<_, String>(11)),
        )
        .await
        .expect("write gate released")
        .expect("recovery write");
        assert_eq!(recovered, 11);
        holder.join().expect("holder thread");
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn failed_write_task_rolls_back_transaction_and_releases_lock() {
        let path = temp_db_path("rollback");
        {
            let connection = Connection::open(&path).expect("open test database");
            connection
                .execute_batch(
                    "PRAGMA journal_mode=WAL;
                     CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, worker INTEGER NOT NULL);",
                )
                .expect("create test schema");
        }
        let db_path = path.clone();
        let error = run_app_data_write("rollback probe", move || {
            let mut connection = Connection::open(&db_path).map_err(|error| error.to_string())?;
            let transaction = connection
                .transaction()
                .map_err(|error| error.to_string())?;
            transaction
                .execute("INSERT INTO events (worker) VALUES (1)", [])
                .map_err(|error| error.to_string())?;
            drop(transaction);
            Err::<(), String>("intentional transaction failure".to_string())
        })
        .await
        .expect_err("must propagate closure error");
        assert_eq!(error, "intentional transaction failure");
        let verify_path = path.clone();
        let rows = run_app_data_read("rollback verify", move || {
            let connection = Connection::open(&verify_path).map_err(|error| error.to_string())?;
            connection
                .query_row("SELECT COUNT(*) FROM events", [], |row| {
                    row.get::<_, i64>(0)
                })
                .map_err(|error| format!("count rows: {error}"))
        })
        .await
        .expect("read after rollback");
        assert_eq!(rows, 0);
        let guard = lock_app_data_write_timeout(Duration::from_secs(5))
            .expect("lock released after rollback");
        drop(guard);

        let (inserted_tx, inserted_rx) = tokio::sync::oneshot::channel();
        let (resume_tx, resume_rx) = tokio::sync::oneshot::channel();
        let write_path = path.clone();
        let task = tokio::spawn(run_app_data_write("started write", move || {
            let mut connection = Connection::open(write_path).map_err(|error| error.to_string())?;
            let transaction = connection
                .transaction()
                .map_err(|error| error.to_string())?;
            transaction
                .execute("INSERT INTO events (worker) VALUES (10)", [])
                .map_err(|error| error.to_string())?;
            inserted_tx
                .send(())
                .map_err(|()| "insert observer closed".to_string())?;
            resume_rx
                .blocking_recv()
                .map_err(|error| error.to_string())?;
            transaction
                .execute("INSERT INTO events (worker) VALUES (20)", [])
                .map_err(|error| error.to_string())?;
            transaction.commit().map_err(|error| error.to_string())
        }));
        tokio::time::timeout(Duration::from_secs(2), inserted_rx)
            .await
            .expect("started transaction must acquire the write lock")
            .expect("first row inserted");
        task.abort();
        assert!(task.await.expect_err("caller aborted").is_cancelled());
        resume_tx.send(()).expect("resume started transaction");
        let verify_path = path.clone();
        let committed = run_app_data_write("verify completed write", move || {
            let connection = Connection::open(verify_path).map_err(|error| error.to_string())?;
            connection
                .query_row("SELECT COUNT(*) FROM events", [], |row| {
                    row.get::<_, i64>(0)
                })
                .map_err(|error| error.to_string())
        })
        .await
        .expect("read after detached transaction releases the write lock");
        assert_eq!(committed, 2);
        remove_db_fixture(&path);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn concurrent_read_and_write_tasks_share_sqlite_without_lock_errors() {
        let path = temp_db_path("concurrent-read-write");
        {
            let connection = Connection::open(&path).expect("open test database");
            connection
                .execute_batch(
                    "PRAGMA journal_mode=WAL;
                     CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, worker INTEGER NOT NULL);",
                )
                .expect("create test schema");
        }
        let mut tasks = Vec::new();
        for worker in 0..6_i64 {
            let db_path = path.clone();
            tasks.push(tokio::spawn(run_app_data_write(
                "concurrent write",
                move || {
                    let mut connection =
                        Connection::open(&db_path).map_err(|error| error.to_string())?;
                    connection
                        .busy_timeout(Duration::from_secs(5))
                        .map_err(|error| error.to_string())?;
                    let transaction = connection
                        .transaction()
                        .map_err(|error| error.to_string())?;
                    for value in [worker, worker + 100] {
                        transaction
                            .execute("INSERT INTO events (worker) VALUES (?1)", [value])
                            .map_err(|error| error.to_string())?;
                    }
                    transaction.commit().map_err(|error| error.to_string())?;
                    Ok(())
                },
            )));
        }
        for reader in 0..6_i64 {
            let db_path = path.clone();
            tasks.push(tokio::spawn(run_app_data_read(
                "concurrent read",
                move || {
                    let connection =
                        Connection::open(&db_path).map_err(|error| error.to_string())?;
                    connection
                        .busy_timeout(Duration::from_secs(5))
                        .map_err(|error| error.to_string())?;
                    for _ in 0..4 {
                        let rows: i64 = connection
                            .query_row("SELECT COUNT(*) FROM events", [], |row| row.get(0))
                            .map_err(|error| format!("reader {reader} count: {error}"))?;
                        assert!(
                            (0..=12).contains(&rows) && rows % 2 == 0,
                            "reader {reader} observed a partial transaction: {rows}"
                        );
                    }
                    Ok(())
                },
            )));
        }
        for task in tasks {
            task.await
                .expect("concurrent task join")
                .expect("concurrent task result");
        }
        let connection = Connection::open(&path).expect("open verify database");
        let rows: i64 = connection
            .query_row("SELECT COUNT(*) FROM events", [], |row| row.get(0))
            .expect("count rows");
        assert_eq!(rows, 12);
        drop(connection);
        remove_db_fixture(&path);
    }
}
