use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::time::Duration;

use super::db::{
    lock_app_data_write_timeout, now_seconds, open_database, run_app_data_read, run_app_data_write,
    APP_DATA_WRITE_TIMEOUT, MAX_PAYLOAD_BYTES,
};

pub(crate) const MAX_CACHE_KEY_BYTES: usize = 512;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppCacheRecord {
    pub namespace: String,
    pub key: String,
    pub payload: String,
    pub expires_at: Option<i64>,
    pub updated_at: i64,
}
fn validate_cache_input(namespace: &str, key: &str, payload: &str) -> Result<(), String> {
    if namespace.is_empty()
        || namespace.len() > 100
        || key.is_empty()
        || key.len() > MAX_CACHE_KEY_BYTES
    {
        return Err("Cache namespace or key has an invalid length".to_string());
    }
    if payload.len() > MAX_PAYLOAD_BYTES {
        return Err(format!(
            "Cache payload exceeds {} MiB",
            MAX_PAYLOAD_BYTES / 1024 / 1024
        ));
    }
    serde_json::from_str::<serde_json::Value>(payload)
        .map_err(|error| format!("Cache payload must be valid JSON: {error}"))?;
    Ok(())
}

fn fetch_cached_record(
    app: &tauri::AppHandle,
    namespace: &str,
    key: &str,
) -> Result<Option<AppCacheRecord>, String> {
    let connection = open_database(app)?;
    let record = connection
        .query_row(
            "SELECT namespace, cache_key, payload, expires_at, updated_at
             FROM cache_entries WHERE namespace = ?1 AND cache_key = ?2",
            params![namespace, key],
            |row| {
                Ok(AppCacheRecord {
                    namespace: row.get(0)?,
                    key: row.get(1)?,
                    payload: row.get(2)?,
                    expires_at: row.get(3)?,
                    updated_at: row.get(4)?,
                })
            },
        )
        .optional()
        .map_err(|error| format!("read app cache: {error}"))?;

    let Some(record) = record else {
        return Ok(None);
    };

    let now = now_seconds();
    if record
        .expires_at
        .is_some_and(|expires_at| expires_at <= now)
    {
        // Best-effort cleanup: if a long writer (index prune, FTS optimize)
        // holds the lock, the row simply expires again on the next read.
        // Never fail a read because of it.
        let Ok(_write) = lock_app_data_write_timeout(Duration::ZERO) else {
            return Ok(None);
        };
        if let Err(error) = connection.execute(
            "DELETE FROM cache_entries WHERE namespace = ?1 AND cache_key = ?2 AND expires_at <= ?3",
            params![record.namespace, record.key, now],
        ) {
            let is_busy = matches!(
                error,
                rusqlite::Error::SqliteFailure(ref failure, _)
                    if failure.code == rusqlite::ErrorCode::DatabaseBusy
            );
            if !is_busy {
                return Err(format!("remove expired cache: {error}"));
            }
        }
        return Ok(None);
    }

    Ok(Some(record))
}

pub fn read_cached_payload(
    app: &tauri::AppHandle,
    namespace: &str,
    key: &str,
) -> Result<Option<String>, String> {
    Ok(fetch_cached_record(app, namespace, key)?.map(|record| record.payload))
}

/// Blocking-pool form of [`read_cached_payload`] for async callers.
pub async fn read_cached_payload_async(
    app: &tauri::AppHandle,
    namespace: &str,
    key: &str,
) -> Result<Option<String>, String> {
    let app = app.clone();
    let namespace = namespace.to_string();
    let key = key.to_string();
    run_app_data_read("read app cache", move || {
        Ok(fetch_cached_record(&app, &namespace, &key)?.map(|record| record.payload))
    })
    .await
}

#[tauri::command]
pub fn get_app_cache(
    app: tauri::AppHandle,
    namespace: String,
    key: String,
) -> Result<Option<AppCacheRecord>, String> {
    fetch_cached_record(&app, &namespace, &key)
}

fn write_cached_payload(
    connection: &rusqlite::Connection,
    namespace: &str,
    key: &str,
    payload: &str,
    ttl_seconds: Option<i64>,
) -> Result<(), String> {
    let expires_at = ttl_seconds
        .filter(|ttl| *ttl > 0)
        .map(|ttl| now_seconds().saturating_add(ttl));
    upsert_cache_payload(connection, namespace, key, payload, expires_at)
}

#[tauri::command]
pub fn put_app_cache(
    app: tauri::AppHandle,
    namespace: String,
    key: String,
    payload: String,
    ttl_seconds: Option<i64>,
) -> Result<(), String> {
    validate_cache_input(&namespace, &key, &payload)?;
    let _write = lock_app_data_write_timeout(APP_DATA_WRITE_TIMEOUT)?;
    let connection = open_database(&app)?;
    write_cached_payload(&connection, &namespace, &key, &payload, ttl_seconds)
}

/// Blocking-pool form of [`put_app_cache`] for async callers. The write lock is
/// acquired inside the blocking closure, never on a Tokio worker.
pub async fn put_app_cache_async(
    app: tauri::AppHandle,
    namespace: String,
    key: String,
    payload: String,
    ttl_seconds: Option<i64>,
) -> Result<(), String> {
    validate_cache_input(&namespace, &key, &payload)?;
    run_app_data_write("write app cache", move || {
        let connection = open_database(&app)?;
        write_cached_payload(&connection, &namespace, &key, &payload, ttl_seconds)
    })
    .await
}

pub(crate) fn put_app_cache_batch(
    app: &tauri::AppHandle,
    entries: &[(&str, &str, &str)],
) -> Result<(), String> {
    for &(namespace, key, payload) in entries {
        validate_cache_input(namespace, key, payload)?;
    }
    let _write = lock_app_data_write_timeout(APP_DATA_WRITE_TIMEOUT)?;
    let mut connection = open_database(app)?;
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    for &(namespace, key, payload) in entries {
        upsert_cache_payload(&transaction, namespace, key, payload, None)?;
    }
    transaction.commit().map_err(|error| error.to_string())
}

fn upsert_cache_payload(
    connection: &rusqlite::Connection,
    namespace: &str,
    key: &str,
    payload: &str,
    expires_at: Option<i64>,
) -> Result<(), String> {
    connection
        .execute(
            "INSERT INTO cache_entries (namespace, cache_key, payload, expires_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(namespace, cache_key) DO UPDATE SET
                payload = excluded.payload,
                expires_at = excluded.expires_at,
                updated_at = excluded.updated_at",
            params![namespace, key, payload, expires_at, now_seconds()],
        )
        .map_err(|error| format!("write app cache: {error}"))?;
    Ok(())
}

#[tauri::command]
pub fn delete_app_cache(
    app: tauri::AppHandle,
    namespace: String,
    key: String,
) -> Result<(), String> {
    let _write = lock_app_data_write_timeout(APP_DATA_WRITE_TIMEOUT)?;
    let connection = open_database(&app)?;
    connection
        .execute(
            "DELETE FROM cache_entries WHERE namespace = ?1 AND cache_key = ?2",
            params![namespace, key],
        )
        .map_err(|error| format!("delete app cache: {error}"))?;
    Ok(())
}

/// Removes rows from `namespaces` that were not written for `max_age_secs`.
/// Versioned keys (the ffprobe file stamps) are never read again after the
/// source changes, so an occasional prune keeps the shared cache bounded.
pub fn prune_cache_namespaces(
    app: &tauri::AppHandle,
    namespaces: &[&str],
    max_age_secs: i64,
) -> Result<usize, String> {
    let _write = lock_app_data_write_timeout(APP_DATA_WRITE_TIMEOUT)?;
    let connection = open_database(app)?;
    prune_cache_namespaces_in(&connection, namespaces, max_age_secs)
}

fn prune_cache_namespaces_in(
    connection: &rusqlite::Connection,
    namespaces: &[&str],
    max_age_secs: i64,
) -> Result<usize, String> {
    let cutoff = now_seconds().saturating_sub(max_age_secs.max(0));
    let mut removed = 0;
    for namespace in namespaces {
        removed += connection
            .execute(
                "DELETE FROM cache_entries WHERE namespace = ?1 AND updated_at < ?2",
                params![namespace, cutoff],
            )
            .map_err(|error| format!("prune app cache: {error}"))?;
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_input_rejects_non_json_and_oversized_payloads() {
        assert!(validate_cache_input("test", "key", "{\"ok\":true}").is_ok());
        assert!(validate_cache_input("test", "key", "not-json").is_err());
        assert!(validate_cache_input("test", "key", &"x".repeat(MAX_PAYLOAD_BYTES + 1)).is_err());
    }

    #[test]
    fn prune_cache_namespaces_removes_only_stale_rows_in_scope() {
        let connection = rusqlite::Connection::open_in_memory().expect("in-memory database");
        crate::app_db::schema::initialize_schema(&connection).expect("schema");
        let now = now_seconds();
        for (namespace, key, updated_at) in [
            ("ffprobe_duration", "stale", now - 100),
            ("ffprobe_duration", "fresh", now),
            ("anilist_media", "other", now - 100),
        ] {
            connection
                .execute(
                    "INSERT INTO cache_entries (namespace, cache_key, payload, expires_at, updated_at)
                     VALUES (?1, ?2, '1', NULL, ?3)",
                    params![namespace, key, updated_at],
                )
                .expect("insert cache row");
        }
        let removed =
            prune_cache_namespaces_in(&connection, &["ffprobe_duration"], 10).expect("prune");
        assert_eq!(removed, 1);
        let remaining: i64 = connection
            .query_row("SELECT COUNT(*) FROM cache_entries", [], |row| row.get(0))
            .expect("count rows");
        assert_eq!(remaining, 2);
    }
}
