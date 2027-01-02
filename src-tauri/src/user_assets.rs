use base64::{engine::general_purpose::STANDARD, Engine as _};
use futures::StreamExt;
use rusqlite::{params, Connection};
use serde::Serialize;
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::Manager;

use crate::scrapers::clients::{
    cookies_to_header, read_body_capped, resolve_proxy, CappedBodyError,
};

const MAX_UPLOAD_IMAGE_BYTES: u64 = 256 * 1024 * 1024;
const MAX_REMOTE_IMAGE_BYTES: usize = 32 * 1024 * 1024;
const MAX_DITHER_BAKE_BYTES: u64 = 512 * 1024 * 1024;
const MAX_DECODED_IMAGE_WIDTH: u32 = 32_768;
const MAX_DECODED_IMAGE_HEIGHT: u32 = 32_768;
const MAX_DECODED_IMAGE_BYTES: u64 = 256 * 1024 * 1024;

const USER_IMAGES_TABLE: &str = "user_images";
const DITHER_IMAGES_TABLE: &str = "dither_images";
const REMOTE_IMAGES_TABLE: &str = "remote_images";
const REMOTE_IMAGE_CACHE_CAP: i64 = 500;

const SOURCE_UPLOAD: &str = "upload";
const SOURCE_REMOTE: &str = "remote";
const REMOTE_SOURCE_NAMES: [&str; 3] = ["collection-cover", "remote-cover", "remote-image"];

static THUMB_GENERATION: LazyLock<Mutex<HashMap<String, tokio_util::sync::CancellationToken>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static IMAGE_CLIENTS: LazyLock<Mutex<HashMap<String, reqwest::Client>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static IMAGE_DOWNLOAD_SLOTS: LazyLock<tokio::sync::Semaphore> =
    LazyLock::new(|| tokio::sync::Semaphore::new(4));
static ASSETS_DB_READY: LazyLock<Mutex<Option<PathBuf>>> = LazyLock::new(|| Mutex::new(None));

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserImage {
    pub id: String,
    pub name: String,
    pub mime_type: String,
    pub path: String,
    pub version: Option<String>,
    pub original_path: Option<String>,
    pub created_at: i64,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DitherImageMeta {
    pub id: String,
    pub name: String,
    pub mime_type: String,
    pub has_original: bool,
    pub created_at: i64,
}

pub fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(assets_root(app)?.join("user_assets.sqlite3"))
}

fn assets_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("app data dir: {e}"))
}

fn images_dir(app: &tauri::AppHandle, table: &str) -> Result<PathBuf, String> {
    Ok(assets_root(app)?.join("images").join(table))
}

/// The directory `fetch_remote_image` writes into; `save_cached_image` only
/// reads files that resolve inside it.
pub fn remote_images_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    images_dir(app, REMOTE_IMAGES_TABLE)
}

fn open_database_at(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create assets dir: {e}"))?;
    }
    let conn = Connection::open(path).map_err(|e| format!("open assets db: {e}"))?;
    conn.busy_timeout(Duration::from_secs(5))
        .map_err(|e| format!("assets db timeout: {e}"))?;
    conn.pragma_update(None, "journal_mode", "WAL")
        .map_err(|e| format!("assets db journal: {e}"))?;
    drop_legacy_blob_schema(&conn)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS user_images (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            source TEXT NOT NULL DEFAULT 'upload'
        );
        CREATE TABLE IF NOT EXISTS dither_images (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            mime_type NOT NULL,
            original_ext TEXT,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS remote_images (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            url TEXT NOT NULL UNIQUE
        );",
    )
    .map_err(|e| format!("assets db schema: {e}"))?;
    ensure_user_images_source(&conn)?;
    Ok(conn)
}

fn open_database(app: &tauri::AppHandle) -> Result<Connection, String> {
    open_database_at(&database_path(app)?)
}

/// Hot-path connection for image caching. The first open initializes the
/// assets schema; later opens skip the DDL and source backfill that otherwise
/// run for every cover the album paints.
fn open_assets_database(app: &tauri::AppHandle) -> Result<Connection, String> {
    let path = database_path(app)?;
    let ready = {
        let guard = crate::sync_utils::lock_or_recover(&ASSETS_DB_READY, "assets db readiness");
        guard.as_deref() == Some(path.as_path())
    };
    if ready {
        let conn = Connection::open(&path).map_err(|e| format!("open assets db: {e}"))?;
        conn.busy_timeout(Duration::from_secs(5))
            .map_err(|e| format!("assets db timeout: {e}"))?;
        return Ok(conn);
    }
    let conn = open_database_at(&path)?;
    *crate::sync_utils::lock_or_recover(&ASSETS_DB_READY, "assets db readiness") = Some(path);
    Ok(conn)
}

/// Adds the `source` column to pre-existing `user_images` tables and backfills it.
/// Fresh tables already carry the column via `CREATE TABLE`. Remote covers written by
/// `download_remote_image` use fixed names, so they can be told apart from real uploads.
fn ensure_user_images_source(conn: &Connection) -> Result<(), String> {
    let has_source: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('user_images') WHERE name = 'source'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("assets db schema check: {e}"))?;
    if has_source == 0 {
        conn.execute(
            "ALTER TABLE user_images ADD COLUMN source TEXT NOT NULL DEFAULT 'upload'",
            [],
        )
        .map_err(|e| format!("assets db source column: {e}"))?;
    }
    let remote_names = REMOTE_SOURCE_NAMES
        .map(|name| format!("'{name}'"))
        .join(",");
    let backfill = format!(
        "UPDATE user_images SET source = 'remote' WHERE source <> 'remote' AND name IN ({remote_names})"
    );
    conn.execute(&backfill, [])
        .map_err(|e| format!("assets db source backfill: {e}"))?;
    Ok(())
}

/// Records where a `user_images` row came from. A fresh row takes the caller source
/// unconditionally; on a hash collision an explicit upload always wins over a cache
/// entry (the same bytes may first arrive as a collection cover and later be
/// uploaded by the user as an icon).
fn record_user_image_source(
    conn: &Connection,
    id: &str,
    source: &str,
    fresh: bool,
) -> Result<(), String> {
    if fresh || source == SOURCE_UPLOAD {
        conn.execute(
            "UPDATE user_images SET source = ?1 WHERE id = ?2",
            params![source, id],
        )
    } else {
        conn.execute(
            "UPDATE user_images SET source = ?1 WHERE id = ?2 AND source <> 'upload'",
            params![source, id],
        )
    }
    .map_err(|e| format!("save image source: {e}"))?;
    Ok(())
}

fn user_image_row_exists(conn: &Connection, id: &str) -> Result<bool, String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM user_images WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map_err(|e| format!("image row check: {e}"))?;
    Ok(count > 0)
}

fn drop_legacy_blob_schema(conn: &Connection) -> Result<(), String> {
    let has_blob_column: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('user_images') WHERE name = 'data'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("assets db schema check: {e}"))?;
    if has_blob_column > 0 {
        conn.execute_batch(
            "DROP TABLE IF EXISTS dither_images; DROP TABLE IF EXISTS user_images; VACUUM;",
        )
        .map_err(|e| format!("assets db legacy wipe: {e}"))?;
        return Ok(());
    }

    let has_table: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'dither_images'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("assets db schema check: {e}"))?;
    if has_table == 0 {
        return Ok(());
    }
    let has_options_column: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('dither_images') WHERE name = 'dither_options'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("assets db schema check: {e}"))?;
    if has_options_column > 0 {
        conn.execute_batch("ALTER TABLE dither_images DROP COLUMN dither_options")
            .map_err(|e| format!("assets db options cleanup: {e}"))?;
    }
    Ok(())
}

pub fn image_mime(bytes: &[u8], extension: Option<&str>) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some("image/png");
    }
    if bytes.starts_with(b"\xff\xd8\xff") {
        return Some("image/jpeg");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    match extension.map(str::to_ascii_lowercase).as_deref() {
        Some("png") => Some("image/png"),
        Some("jpg" | "jpeg") => Some("image/jpeg"),
        Some("gif") => Some("image/gif"),
        Some("webp") => Some("image/webp"),
        _ => None,
    }
}

fn mime_ext(mime_type: &str) -> &'static str {
    match mime_type {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        _ => "img",
    }
}

fn image_too_large_error(max_bytes: u64) -> String {
    format!(
        "Image must be smaller than {} MiB",
        max_bytes / (1024 * 1024)
    )
}

fn remote_image_too_large_error() -> String {
    format!(
        "Downloaded image is too large (limit {} MiB)",
        MAX_REMOTE_IMAGE_BYTES / (1024 * 1024)
    )
}

#[derive(Debug)]
enum BoundedFileError {
    Io(std::io::Error),
    Empty,
    TooLarge,
}

/// Reads a regular file through a bounded `max_bytes + 1` window. The
/// metadata check rejects obvious oversized files before reading; the actual
/// byte count catches a file that grew after the metadata snapshot.
fn read_file_bounded(path: &Path, max_bytes: u64) -> Result<Vec<u8>, BoundedFileError> {
    let mut file = fs::File::open(path).map_err(BoundedFileError::Io)?;
    let metadata = file.metadata().map_err(BoundedFileError::Io)?;
    read_file_handle_bounded(&mut file, &metadata, max_bytes)
}

fn read_file_handle_bounded(
    file: &mut fs::File,
    metadata: &fs::Metadata,
    max_bytes: u64,
) -> Result<Vec<u8>, BoundedFileError> {
    if !metadata.is_file() {
        return Err(BoundedFileError::Io(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "image source must be a regular file",
        )));
    }
    if metadata.len() > max_bytes {
        return Err(BoundedFileError::TooLarge);
    }
    let expected = usize::try_from(metadata.len()).map_err(|_| BoundedFileError::TooLarge)?;
    let mut data = Vec::new();
    if let Err(error) = data.try_reserve_exact(expected) {
        return Err(BoundedFileError::Io(std::io::Error::other(format!(
            "reserve image buffer: {error}"
        ))));
    }
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        // Read at most the remaining capacity plus one byte so exact-limit files
        // succeed and any byte beyond the limit is detected without reading the
        // rest of an oversized file.
        let remaining = max_bytes
            .saturating_sub(data.len() as u64)
            .saturating_add(1);
        let limit = usize::try_from(remaining)
            .map_or(buffer.len(), |left| left.min(buffer.len()))
            .max(1);
        let read = file
            .read(&mut buffer[..limit])
            .map_err(BoundedFileError::Io)?;
        if read == 0 {
            break;
        }
        if (data.len() as u64).saturating_add(read as u64) > max_bytes {
            return Err(BoundedFileError::TooLarge);
        }
        data.extend_from_slice(&buffer[..read]);
    }
    if data.is_empty() {
        return Err(BoundedFileError::Empty);
    }
    Ok(data)
}

fn read_upload_image_file(path: &Path, max_bytes: u64) -> Result<Vec<u8>, String> {
    let metadata = fs::metadata(path).map_err(|e| format!("image metadata: {e}"))?;
    if !metadata.is_file() {
        return Err("Image must be a non-empty file".to_string());
    }
    if metadata.len() > max_bytes {
        return Err(image_too_large_error(max_bytes));
    }
    match read_file_bounded(path, max_bytes) {
        Ok(data) => Ok(data),
        Err(BoundedFileError::Io(error)) => Err(format!("read image: {error}")),
        Err(BoundedFileError::Empty) => Err("Image must be a non-empty file".to_string()),
        Err(BoundedFileError::TooLarge) => Err(image_too_large_error(max_bytes)),
    }
}

fn image_decode_limits() -> image::Limits {
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_DECODED_IMAGE_WIDTH);
    limits.max_image_height = Some(MAX_DECODED_IMAGE_HEIGHT);
    limits.max_alloc = Some(MAX_DECODED_IMAGE_BYTES);
    limits
}

fn decode_image_bounded(bytes: &[u8]) -> Result<image::DynamicImage, image::ImageError> {
    let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes));
    reader.limits(image_decode_limits());
    reader.with_guessed_format()?.decode()
}

fn now_seconds() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn content_id(bytes: &[u8]) -> String {
    hex::encode(Sha1::digest(bytes))[..20].to_string()
}

const COVER_DIFF_EDGE: u32 = 64;
const COVER_PIXEL_THRESHOLD: f32 = 0.08;
const COVER_SAME_FRACTION: f64 = 0.01;
const COVER_ASPECT_TOLERANCE: f64 = 0.02;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CoverDiff {
    Same,
    Different,
}

fn rgb_to_yiq(pixel: image::Rgb<u8>) -> (f32, f32, f32) {
    let r = f32::from(pixel[0]) / 255.0;
    let green = f32::from(pixel[1]) / 255.0;
    let b = f32::from(pixel[2]) / 255.0;
    (
        0.299f32.mul_add(r, 0.587f32.mul_add(green, 0.114 * b)),
        0.596f32.mul_add(r, (-0.274f32).mul_add(green, -0.322 * b)),
        0.211f32.mul_add(r, (-0.523f32).mul_add(green, 0.312 * b)),
    )
}

fn yiq_pixel_diff(left: image::Rgb<u8>, right: image::Rgb<u8>) -> f32 {
    let (left_y, left_i, left_q) = rgb_to_yiq(left);
    let (right_y, right_i, right_q) = rgb_to_yiq(right);
    let dy = 0.5053 * (left_y - right_y);
    let di = 0.299 * (left_i - right_i);
    let dq = 0.1957 * (left_q - right_q);
    f32::mul_add(dq, dq, f32::mul_add(di, di, dy * dy)).sqrt()
}

/// Compares two covers pixel by pixel in YIQ space.
///
/// Different aspect ratios count as different art. GIF/WebP fail to decode
/// with the current `image` features and report `Err` so callers keep
/// storing the new bytes.
///
/// # Errors
///
/// Returns `Err` when either input fails to decode or has no pixels.
pub fn compare_cover_bytes(old: &[u8], new: &[u8]) -> Result<CoverDiff, String> {
    if old == new {
        return Ok(CoverDiff::Same);
    }
    let old_image =
        decode_image_bounded(old).map_err(|error| format!("decode old cover: {error}"))?;
    let new_image =
        decode_image_bounded(new).map_err(|error| format!("decode new cover: {error}"))?;
    let (old_w, old_h) = (f64::from(old_image.width()), f64::from(old_image.height()));
    let (new_w, new_h) = (f64::from(new_image.width()), f64::from(new_image.height()));
    if old_w < 1.0 || old_h < 1.0 || new_w < 1.0 || new_h < 1.0 {
        return Err("cover has no pixels".to_string());
    }
    if ((old_w / old_h) - (new_w / new_h)).abs() > COVER_ASPECT_TOLERANCE {
        return Ok(CoverDiff::Different);
    }
    let small_old = old_image
        .resize_exact(
            COVER_DIFF_EDGE,
            COVER_DIFF_EDGE,
            image::imageops::FilterType::Triangle,
        )
        .to_rgb8();
    let small_new = new_image
        .resize_exact(
            COVER_DIFF_EDGE,
            COVER_DIFF_EDGE,
            image::imageops::FilterType::Triangle,
        )
        .to_rgb8();
    let mut different = 0u64;
    for (left, right) in small_old.pixels().zip(small_new.pixels()) {
        if yiq_pixel_diff(*left, *right) > COVER_PIXEL_THRESHOLD {
            different += 1;
        }
    }
    let total = u64::from(COVER_DIFF_EDGE) * u64::from(COVER_DIFF_EDGE);
    let fraction = different as f64 / total as f64;
    Ok(if fraction <= COVER_SAME_FRACTION {
        CoverDiff::Same
    } else {
        CoverDiff::Different
    })
}
const THUMB_W: u32 = 336;
/// Bumped whenever the thumbnail output changes shape (width, encoder,
/// quality). The version is part of the file name, so a bump makes old thumbs
/// unreachable and they are regenerated instead of being served forever.
const THUMB_GENERATOR_VERSION: u32 = 2;
const THUMB_PREFIX: &str = "t336_";

fn thumb_id(id: &str) -> String {
    if id.starts_with(THUMB_PREFIX) {
        id.to_string()
    } else {
        format!("{THUMB_PREFIX}v{THUMB_GENERATOR_VERSION}_{id}")
    }
}

#[must_use]
pub fn make_thumb336(bytes: &[u8]) -> Option<Vec<u8>> {
    make_thumb336_with_cancel(bytes, &tokio_util::sync::CancellationToken::new())
}

pub fn make_thumb336_with_cancel(
    bytes: &[u8],
    cancel: &tokio_util::sync::CancellationToken,
) -> Option<Vec<u8>> {
    if cancel.is_cancelled() {
        return None;
    }
    let mime_type = image_mime(bytes, None)?;
    if mime_type != "image/png" && mime_type != "image/jpeg" {
        return None;
    }
    if cancel.is_cancelled() {
        return None;
    }
    let image = decode_image_bounded(bytes).ok()?;
    let resized = if image.width() > THUMB_W {
        let height = (u64::from(image.height()) * u64::from(THUMB_W) / u64::from(image.width()))
            .max(1) as u32;
        image.resize(THUMB_W, height, image::imageops::FilterType::Triangle)
    } else {
        image
    };
    if cancel.is_cancelled() {
        return None;
    }
    let owned_rgb;
    let rgb: &image::RgbImage = if let image::DynamicImage::ImageRgb8(image) = &resized {
        image
    } else {
        owned_rgb = resized.to_rgb8();
        &owned_rgb
    };
    if cancel.is_cancelled() {
        return None;
    }
    let mut out = Vec::with_capacity((bytes.len() / 4 + 1024).min(64 * 1024));
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 80)
        .encode_image(rgb)
        .ok()?;
    if cancel.is_cancelled() || out.is_empty() {
        return None;
    }
    Some(out)
}

fn ensure_thumb(
    conn: &Connection,
    dir: &Path,
    id: &str,
    name: &str,
    orig_bytes: &[u8],
    source: &str,
) {
    if id.starts_with(THUMB_PREFIX) {
        return;
    }
    let tid = thumb_id(id);
    if dir.join(format!("{tid}.jpg")).is_file() {
        return;
    }
    // Cancel any in-flight generation for the same source, then register this
    // one so a newer request can cancel it before it writes stale bytes.
    let generation_key = format!("{}::{}", dir.display(), id);
    let token = tokio_util::sync::CancellationToken::new();
    {
        let mut guard =
            crate::sync_utils::lock_or_recover(&THUMB_GENERATION, "thumbnail generations");
        if let Some(existing) = guard.get(&generation_key) {
            existing.cancel();
        }
        guard.insert(generation_key.clone(), token.clone());
    }
    let thumb = make_thumb336_with_cancel(orig_bytes, &token);
    let mut guard = crate::sync_utils::lock_or_recover(&THUMB_GENERATION, "thumbnail generations");
    if guard.get(&generation_key) != Some(&token) {
        return;
    }
    guard.remove(&generation_key);
    drop(guard);
    let Some(thumb) = thumb else {
        return;
    };
    if dir.join(format!("{tid}.jpg")).is_file()
        || !user_image_row_exists(conn, id).unwrap_or(false)
        || write_image_file(dir, &format!("{tid}.jpg"), &thumb).is_err()
    {
        return;
    }
    let fresh = !user_image_row_exists(conn, &tid).unwrap_or(false);
    let _ = conn.execute(
        "INSERT OR IGNORE INTO user_images (id, name, mime_type, source, created_at) VALUES (?1, ?2, 'image/jpeg', ?3, ?4)",
        params![tid, name, source, now_seconds()],
    );
    let _ = record_user_image_source(conn, &tid, source, fresh);
}
fn remote_thumb_file(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{}.jpg", thumb_id(id)))
}

fn write_remote_thumb(dir: &Path, id: &str, orig_bytes: &[u8]) -> Option<PathBuf> {
    let thumb = make_thumb336(orig_bytes)?;
    write_image_file(dir, &format!("{}.jpg", thumb_id(id)), &thumb).ok()
}

fn write_image_file(dir: &Path, file_name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| format!("create image dir: {e}"))?;
    let path = dir.join(file_name);
    let temp = dir.join(format!(".{file_name}.tmp"));
    fs::write(&temp, bytes).map_err(|e| format!("write image file: {e}"))?;
    fs::rename(&temp, &path).map_err(|e| format!("commit image file: {e}"))?;
    Ok(path)
}

fn file_version(path: &Path) -> Option<String> {
    let metadata = fs::metadata(path).ok()?;
    let age = metadata.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(format!("{}-{}", age.as_nanos(), metadata.len()))
}

fn existing_file(dir: &Path, names: &[String]) -> Option<PathBuf> {
    names
        .iter()
        .map(|name| dir.join(name))
        .find(|path| path.is_file())
}

fn remove_image_files(dir: &Path, base_names: &[String]) {
    for name in base_names {
        let _ = fs::remove_file(dir.join(name));
    }
}

fn image_file_names(id: &str, suffix: &str, exts: &[&str]) -> Vec<String> {
    exts.iter()
        .map(|ext| {
            if suffix.is_empty() {
                format!("{id}.{ext}")
            } else {
                format!("{id}.{suffix}.{ext}")
            }
        })
        .collect()
}

fn data_file_names(id: &str) -> Vec<String> {
    image_file_names(id, "", &["png", "jpg", "gif", "webp", "img"])
}

fn dither_original_file_names(id: &str) -> Vec<String> {
    image_file_names(id, "original", &["png", "jpg", "gif", "webp", "img"])
}

fn import_image_bytes(
    dir: &Path,
    conn: &Connection,
    table: &str,
    bytes: &[u8],
    name: String,
) -> Result<(), String> {
    let id = content_id(bytes);
    let mime_type = image_mime(bytes, None)
        .ok_or_else(|| "Unsupported image. Use PNG, JPEG, GIF, or WebP.".to_string())?;
    write_image_file(dir, &format!("{id}.{}", mime_ext(mime_type)), bytes)?;
    conn.execute(
        &format!(
            "INSERT OR IGNORE INTO {table} (id, name, mime_type, created_at) VALUES (?1, ?2, ?3, ?4)"
        ),
        params![id, name, mime_type, now_seconds()],
    )
    .map_err(|e| format!("save image: {e}"))?;
    Ok(())
}

fn user_image_from_row(
    id: String,
    name: String,
    mime_type: String,
    source: String,
    dir: &Path,
) -> Result<UserImage, String> {
    let path = dir.join(format!("{id}.{}", mime_ext(&mime_type)));
    if !path.is_file() {
        return Err(format!("image file missing: {id}"));
    }
    Ok(UserImage {
        id,
        name,
        path: path.to_string_lossy().into_owned(),
        version: None,
        original_path: None,
        mime_type,
        created_at: 0,
        source,
    })
}

fn dither_image_from_row(
    id: String,
    name: String,
    mime_type: String,
    original_ext: Option<String>,
    dir: &Path,
) -> Result<UserImage, String> {
    let path = dir.join(format!("{id}.{}", mime_ext(&mime_type)));
    if !path.is_file() {
        return Err(format!("image file missing: {id}"));
    }
    let original_path = original_ext.and_then(|ext| {
        let candidate = dir.join(format!("{id}.original.{ext}"));
        candidate
            .is_file()
            .then(|| candidate.to_string_lossy().into_owned())
    });
    Ok(UserImage {
        id,
        name,
        path: path.to_string_lossy().into_owned(),
        version: file_version(&path),
        original_path,
        mime_type,
        created_at: 0,
        source: SOURCE_UPLOAD.to_string(),
    })
}

const fn fill_created_at(mut image: UserImage, created_at: i64) -> UserImage {
    image.created_at = created_at;
    image
}

#[tauri::command]
pub fn import_user_image(app: tauri::AppHandle, path: String) -> Result<UserImage, String> {
    let source = Path::new(&path);
    let data = read_upload_image_file(source, MAX_UPLOAD_IMAGE_BYTES)?;
    image_mime(&data, source.extension().and_then(|v| v.to_str()))
        .ok_or_else(|| "Unsupported image. Use PNG, JPEG, GIF, or WebP.".to_string())?;
    let name = source
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("uploaded-image")
        .chars()
        .take(120)
        .collect::<String>();
    let dir = images_dir(&app, USER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    let id = content_id(&data);
    let fresh = !user_image_row_exists(&conn, &id)?;
    import_image_bytes(&dir, &conn, USER_IMAGES_TABLE, &data, name.clone())?;
    record_user_image_source(&conn, &id, SOURCE_UPLOAD, fresh)?;
    ensure_thumb(&conn, &dir, &id, &name, &data, SOURCE_UPLOAD);
    load_user_image(&conn, &dir, &id)
}

fn client_for_image_proxy(
    proxy: Option<&str>,
    user_agent: &str,
) -> Result<reqwest::Client, String> {
    let key = format!("{user_agent}\n{}", proxy.unwrap_or_default());
    let cached = crate::sync_utils::lock_or_recover(&IMAGE_CLIENTS, "image http clients")
        .get(&key)
        .cloned();
    if let Some(client) = cached {
        return Ok(client);
    }
    let client = if let Some(url) = proxy {
        let proxy = reqwest::Proxy::all(url).map_err(|e| format!("Invalid proxy URL: {e}"))?;
        reqwest::Client::builder()
            .user_agent(user_agent)
            .proxy(proxy)
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| format!("image http client (proxy): {e}"))?
    } else {
        reqwest::Client::builder()
            .user_agent(user_agent)
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| format!("image http client: {e}"))?
    };
    crate::sync_utils::lock_or_recover(&IMAGE_CLIENTS, "image http clients")
        .insert(key, client.clone());
    Ok(client)
}

struct SiteImageAuth {
    referer: String,
    cookie: String,
    user_agent: String,
}

fn site_for_image(url: &str) -> Option<&'static str> {
    let parsed = url::Url::parse(url).ok()?;
    let host = parsed.host_str()?.to_lowercase();
    let on = |domain: &str| host == domain || host.ends_with(&format!(".{domain}"));
    if on("rutracker.org") {
        return Some("rutracker");
    }
    if on("erai-raws.info") {
        return Some("erai-raws");
    }
    None
}

fn site_image_auth(app: &tauri::AppHandle, url: &str) -> Option<SiteImageAuth> {
    match site_for_image(url)? {
        "rutracker" => Some(SiteImageAuth {
            referer: "https://rutracker.org/forum/index.php".to_string(),
            cookie: cookies_to_header(&crate::auth::load_rutracker_cookies(app)),
            user_agent: crate::auth::load_rutracker_user_agent(app)
                .unwrap_or_else(|| "iluhaAnime/3.0".to_string()),
        }),
        _ => Some(SiteImageAuth {
            referer: "https://www.erai-raws.info/".to_string(),
            cookie: cookies_to_header(&crate::auth::load_erai_cookies()),
            user_agent: "iluhaAnime/3.0".to_string(),
        }),
    }
}

#[allow(non_snake_case)]
#[tauri::command]
pub async fn download_remote_image(
    app: tauri::AppHandle,
    url: String,
    name_hint: Option<String>,
    nameHint: Option<String>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
    previousId: Option<String>,
) -> Result<UserImage, String> {
    let url = url.trim();
    if url.is_empty() || url.len() > 4_096 {
        return Err("Remote image URL is empty or too long".to_string());
    }
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Remote image URL must use http(s)".to_string());
    }
    let name_hint = name_hint.or(nameHint);
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let site_auth = site_image_auth(&app, url);
    let user_agent = site_auth
        .as_ref()
        .map_or("iluhaAnime/3.0", |auth| auth.user_agent.as_str());
    let client = client_for_image_proxy(proxy.as_deref(), user_agent)?;
    let mut request = client.get(url);
    if let Some(auth) = &site_auth {
        request = request.header(reqwest::header::REFERER, &auth.referer);
        if !auth.cookie.is_empty() {
            request = request.header(reqwest::header::COOKIE, &auth.cookie);
        }
    }
    let response = request
        .send()
        .await
        .map_err(|e| format!("image download: {e}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "image download failed: status {}",
            response.status()
        ));
    }
    let data = match read_body_capped(response, MAX_REMOTE_IMAGE_BYTES).await {
        Ok(data) => data,
        Err(CappedBodyError::TooLarge) => return Err(remote_image_too_large_error()),
        Err(CappedBodyError::Read(error)) => {
            return Err(format!("image body: {error}"));
        }
    };
    if data.is_empty() {
        return Err("Downloaded image is empty".to_string());
    }
    if image_mime(&data, None).is_none() {
        return Err("Downloaded data is not a supported image (PNG/JPEG/GIF/WebP)".to_string());
    }
    let name = name_hint.as_deref().filter(|s| !s.is_empty()).map_or_else(
        || "remote-cover".to_string(),
        |s| s.chars().take(120).collect::<String>(),
    );
    let dir = images_dir(&app, USER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    if let Some(previous) = previousId.as_deref().filter(|id| !id.trim().is_empty()) {
        if let Ok(Some(old_bytes)) = read_user_image_bytes(&app, previous) {
            if matches!(compare_cover_bytes(&old_bytes, &data), Ok(CoverDiff::Same)) {
                return load_user_image(&conn, &dir, previous);
            }
        }
    }
    let id = content_id(&data);
    let fresh = !user_image_row_exists(&conn, &id)?;
    import_image_bytes(&dir, &conn, USER_IMAGES_TABLE, &data, name.clone())?;
    record_user_image_source(&conn, &id, SOURCE_REMOTE, fresh)?;
    ensure_thumb(&conn, &dir, &id, &name, &data, SOURCE_REMOTE);
    load_user_image(&conn, &dir, &id)
}

fn lookup_remote_image_row(dir: &Path, conn: &Connection, url: &str) -> Option<UserImage> {
    let (id, name, mime_type): (String, String, String) = conn
        .query_row(
            "SELECT id, name, mime_type FROM remote_images WHERE url = ?1",
            params![url],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .ok()?;
    user_image_from_row(id, name, mime_type, SOURCE_REMOTE.to_string(), dir).ok()
}

/// Points a cached row at its 336 px thumbnail when one exists: the webview
/// only needs the small copy to paint an attachment or a cover.
fn remote_image_with_thumb(dir: &Path, image: UserImage) -> UserImage {
    let thumb = remote_thumb_file(dir, &image.id);
    if !thumb.is_file() {
        return image;
    }
    UserImage {
        path: thumb.to_string_lossy().into_owned(),
        mime_type: "image/jpeg".to_string(),
        ..image
    }
}

fn lookup_remote_image(dir: &Path, conn: &Connection, url: &str) -> Option<UserImage> {
    lookup_remote_image_row(dir, conn, url).map(|image| remote_image_with_thumb(dir, image))
}

fn evict_remote_image_cache(dir: &Path, conn: &Connection, cap: i64) -> Result<(), String> {
    let stale: Vec<(String, String)> = conn
        .prepare(
            "SELECT id, mime_type FROM remote_images ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?1",
        )
        .map_err(|e| format!("remote image cache query: {e}"))?
        .query_map([cap], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| format!("remote image cache scan: {e}"))?
        .collect::<Result<Vec<(String, String)>, _>>()
        .map_err(|e| format!("remote image cache scan: {e}"))?;
    for (id, mime_type) in &stale {
        conn.execute("DELETE FROM remote_images WHERE id = ?1", params![id])
            .map_err(|e| format!("remote image cache prune: {e}"))?;
        remove_image_files(dir, &[format!("{id}.{}", mime_ext(mime_type))]);
        remove_image_files(dir, &[format!("{}.jpg", thumb_id(id))]);
    }
    Ok(())
}

#[allow(clippy::too_many_lines)]
async fn fetch_remote_image_core(
    app: tauri::AppHandle,
    url: String,
    proxy: Option<String>,
    referer: Option<String>,
    full_size: bool,
) -> Result<UserImage, String> {
    let url = url.trim().to_string();
    if url.is_empty() || url.len() > 4_096 {
        return Err("Remote image URL is empty or too long".to_string());
    }
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Remote image URL must use http(s)".to_string());
    }
    let referer = referer
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if let Some(value) = referer {
        if !value.starts_with("https://") && !value.starts_with("http://") {
            return Err("Image referer must use http(s)".to_string());
        }
    }
    // `full_size` is the export switch used by "Save image as..." and "Copy image":
    // those must get the cached original, never the 336 px display thumbnail.
    let dir = images_dir(&app, REMOTE_IMAGES_TABLE)?;
    let lookup_app = app.clone();
    let lookup_dir = dir.clone();
    let lookup_url = url.clone();
    let cached = tauri::async_runtime::spawn_blocking(move || {
        let conn = open_assets_database(&lookup_app)?;
        if full_size {
            Ok::<Option<UserImage>, String>(lookup_remote_image_row(
                &lookup_dir,
                &conn,
                &lookup_url,
            ))
        } else {
            Ok::<Option<UserImage>, String>(lookup_remote_image(&lookup_dir, &conn, &lookup_url))
        }
    })
    .await
    .map_err(|e| format!("cached image lookup task: {e}"))??;
    if let Some(image) = cached {
        return Ok(image);
    }
    let client = client_for_image_proxy(proxy.as_deref(), "iluhaAnime/3.0")?;
    let download_slot = IMAGE_DOWNLOAD_SLOTS
        .acquire()
        .await
        .map_err(|_| "Image download slot is closed".to_string())?;
    let mut data = Vec::new();
    let mut body_error = String::new();
    for attempt in 0..2 {
        let mut request = client.get(&url);
        // Some cover CDNs (AnimeLib's imglib) answer 403 unless the site's own
        // page is named as the referer; the webview cannot send one itself.
        if let Some(value) = referer {
            request = request.header(reqwest::header::REFERER, value);
        }
        if attempt > 0 {
            // A proxy or a stale keep-alive connection can break the body
            // mid-stream ("error decoding response body"). Retry once on a
            // fresh connection and ask for uncompressed bytes so a broken
            // decoder cannot fail the whole cover.
            request = request
                .header(reqwest::header::ACCEPT_ENCODING, "identity")
                .header(reqwest::header::CONNECTION, "close");
        }
        let response = request
            .send()
            .await
            .map_err(|e| format!("cached image download: {e}"))?;
        if !response.status().is_success() {
            return Err(format!(
                "cached image download failed: status {}",
                response.status()
            ));
        }
        match read_body_capped(response, MAX_REMOTE_IMAGE_BYTES).await {
            Ok(bytes) => {
                data = bytes;
                break;
            }
            Err(CappedBodyError::TooLarge) => return Err(remote_image_too_large_error()),
            Err(CappedBodyError::Read(error)) => {
                body_error = format!("cached image body: {error}");
            }
        }
    }
    drop(download_slot);
    if data.is_empty() {
        return Err(if body_error.is_empty() {
            "Downloaded image is empty".to_string()
        } else {
            body_error
        });
    }
    let mime_type = image_mime(&data, None).ok_or_else(|| {
        "Downloaded data is not a supported image (PNG/JPEG/GIF/WebP)".to_string()
    })?;
    let save_app = app.clone();
    let save_dir = dir;
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_assets_database(&save_app)?;
        let id = content_id(&data);
        write_image_file(&save_dir, &format!("{id}.{}", mime_ext(mime_type)), &data)?;
        conn.execute(
            "INSERT OR REPLACE INTO remote_images (id, name, mime_type, created_at, url) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, "remote-image", mime_type, now_seconds(), url],
        )
        .map_err(|e| format!("save cached image: {e}"))?;
        evict_remote_image_cache(&save_dir, &conn, REMOTE_IMAGE_CACHE_CAP)?;
        if !full_size {
            if let Some(thumb_path) = write_remote_thumb(&save_dir, &id, &data) {
                return Ok(UserImage {
                    id: id.clone(),
                    name: "remote-image".to_string(),
                    path: thumb_path.to_string_lossy().into_owned(),
                    version: None,
                    original_path: None,
                    mime_type: "image/jpeg".to_string(),
                    created_at: 0,
                    source: SOURCE_REMOTE.to_string(),
                });
            }
        }
        user_image_from_row(
            id,
            "remote-image".into(),
            mime_type.to_string(),
            SOURCE_REMOTE.to_string(),
            &save_dir,
        )
    })
    .await
    .map_err(|e| format!("cached image save task: {e}"))?
}

#[allow(non_snake_case)]
#[tauri::command]
pub async fn fetch_remote_image(
    app: tauri::AppHandle,
    url: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
    referer: Option<String>,
    full: Option<bool>,
) -> Result<UserImage, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    fetch_remote_image_core(app, url, proxy, referer, full.unwrap_or(false)).await
}

/// Batch display covers for grid prefetch: one IPC call, one shared HTTP client
/// pool, and per-URL failures become `null` instead of failing the whole page.
#[allow(non_snake_case)]
#[tauri::command]
pub async fn fetch_remote_images(
    app: tauri::AppHandle,
    urls: Vec<String>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<Option<UserImage>>, String> {
    if urls.len() > 32 {
        return Err("At most 32 images per batch".to_string());
    }
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let mut results = vec![None; urls.len()];
    let tasks = urls.into_iter().enumerate().map(|(index, url)| {
        let app = app.clone();
        let proxy = proxy.clone();
        async move {
            let image = fetch_remote_image_core(app, url, proxy, None, false)
                .await
                .ok();
            (index, image)
        }
    });
    let fetched: Vec<(usize, Option<UserImage>)> = futures::stream::iter(tasks)
        .buffer_unordered(4)
        .collect()
        .await;
    for (index, image) in fetched {
        results[index] = image;
    }
    Ok(results)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteImageStats {
    pub count: i64,
    pub bytes: u64,
}

fn remote_image_stats(dir: &Path, conn: &Connection) -> Result<RemoteImageStats, String> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM remote_images", [], |row| row.get(0))
        .map_err(|e| format!("remote images count: {e}"))?;
    let mut bytes = 0u64;
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    bytes += meta.len();
                }
            }
        }
    }
    Ok(RemoteImageStats { count, bytes })
}

fn clear_remote_images(dir: &Path, conn: &Connection) -> Result<usize, String> {
    let rows: Vec<(String, String)> = conn
        .prepare("SELECT id, mime_type FROM remote_images")
        .map_err(|e| format!("remote images scan: {e}"))?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| format!("remote images scan: {e}"))?
        .collect::<Result<Vec<(String, String)>, _>>()
        .map_err(|e| format!("remote images scan: {e}"))?;
    let mut names: Vec<String> = Vec::new();
    for (id, mime) in &rows {
        names.push(format!("{id}.{}", mime_ext(mime)));
        names.push(format!("{}.jpg", thumb_id(id)));
    }
    remove_image_files(dir, &names);
    conn.execute("DELETE FROM remote_images", [])
        .map_err(|e| format!("remote images clear: {e}"))?;
    Ok(rows.len())
}

#[tauri::command]
pub fn get_remote_images_stats(app: tauri::AppHandle) -> Result<RemoteImageStats, String> {
    let dir = images_dir(&app, REMOTE_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    remote_image_stats(&dir, &conn)
}

#[tauri::command]
pub fn clear_remote_image_cache(app: tauri::AppHandle) -> Result<usize, String> {
    let dir = images_dir(&app, REMOTE_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    clear_remote_images(&dir, &conn)
}

#[tauri::command]
pub fn list_user_images(app: tauri::AppHandle) -> Result<Vec<UserImage>, String> {
    let dir = images_dir(&app, USER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    let mut statement = conn
        .prepare("SELECT id, name, mime_type, source, created_at FROM user_images ORDER BY created_at DESC")
        .map_err(|e| format!("list images: {e}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })
        .map_err(|e| format!("list image rows: {e}"))?;
    Ok(rows
        .filter_map(Result::ok)
        .filter_map(|(id, name, mime_type, source, created_at)| {
            user_image_from_row(id, name, mime_type, source, &dir)
                .ok()
                .map(|image| fill_created_at(image, created_at))
        })
        .collect())
}

fn load_user_image(conn: &Connection, dir: &Path, id: &str) -> Result<UserImage, String> {
    let (row_id, name, mime_type, source, created_at): (String, String, String, String, i64) = conn
        .query_row(
            "SELECT id, name, mime_type, source, created_at FROM user_images WHERE id = ?1",
            params![id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .map_err(|_| format!("image not found: {id}"))?;
    let original =
        user_image_from_row(row_id.clone(), name.clone(), mime_type, source.clone(), dir)
            .map(|image| fill_created_at(image, created_at))?;
    if row_id.starts_with(THUMB_PREFIX) {
        return Ok(original);
    }
    let thumb_path = dir.join(format!("{}.jpg", thumb_id(&row_id)));
    if !thumb_path.is_file() {
        if let Ok(bytes) = read_file_bounded(Path::new(&original.path), MAX_UPLOAD_IMAGE_BYTES) {
            ensure_thumb(conn, dir, &row_id, &name, &bytes, &source);
        }
    }
    if thumb_path.is_file() {
        Ok(UserImage {
            path: thumb_path.to_string_lossy().into_owned(),
            mime_type: "image/jpeg".to_string(),
            ..original
        })
    } else {
        Ok(original)
    }
}

#[tauri::command]
pub async fn get_user_image(app: tauri::AppHandle, id: String) -> Result<UserImage, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = images_dir(&app, USER_IMAGES_TABLE)?;
        let conn = open_database(&app)?;
        load_user_image(&conn, &dir, &id)
    })
    .await
    .map_err(|e| format!("user image lookup task: {e}"))?
}

fn remove_user_image(conn: &Connection, dir: &Path, id: &str) -> Result<(), String> {
    let generation_key = format!("{}::{id}", dir.display());
    let mut guard = crate::sync_utils::lock_or_recover(&THUMB_GENERATION, "thumbnail generations");
    if let Some(token) = guard.remove(&generation_key) {
        token.cancel();
    }
    drop(guard);
    let changed = conn
        .execute("DELETE FROM user_images WHERE id = ?1", params![id])
        .map_err(|e| format!("delete image: {e}"))?;
    let tid = thumb_id(id);
    let thumb_changed = if tid == id {
        0
    } else {
        conn.execute("DELETE FROM user_images WHERE id = ?1", params![tid])
            .map_err(|e| format!("delete image: {e}"))?
    };
    if changed + thumb_changed > 0 {
        let mut names = data_file_names(id);
        if tid != id {
            names.extend(data_file_names(&tid));
        }
        remove_image_files(dir, &names);
    }
    Ok(())
}

#[tauri::command]
pub fn delete_user_image(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let dir = images_dir(&app, USER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    remove_user_image(&conn, &dir, &id)
}

fn dither_data_file(id: &str, mime_type: &str) -> String {
    format!("{id}.{}", mime_ext(mime_type))
}

fn dither_original_file(id: &str, original_ext: &str) -> String {
    format!("{id}.original.{original_ext}")
}

fn import_dither_bytes(
    dir: &Path,
    conn: &Connection,
    data: &[u8],
    name: String,
    mime_type: &str,
) -> Result<String, String> {
    let id = content_id(data);
    let ext = mime_ext(mime_type);
    if existing_file(dir, &data_file_names(&id)).is_none() {
        write_image_file(dir, &dither_data_file(&id, mime_type), data)?;
    }
    if existing_file(dir, &dither_original_file_names(&id)).is_none() {
        write_image_file(dir, &dither_original_file(&id, ext), data)?;
    }
    conn.execute(
        "INSERT OR IGNORE INTO dither_images (id, name, mime_type, original_ext, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, name, mime_type, ext, now_seconds()],
    )
    .map_err(|e| format!("save image: {e}"))?;
    Ok(id)
}

#[tauri::command]
pub async fn import_dither_image(app: tauri::AppHandle, path: String) -> Result<UserImage, String> {
    tauri::async_runtime::spawn_blocking(move || import_dither_file(app, &path))
        .await
        .map_err(|error| format!("import wallpaper task: {error}"))?
}

fn import_dither_file(app: tauri::AppHandle, path: &str) -> Result<UserImage, String> {
    let source = Path::new(path);
    let data = read_upload_image_file(source, MAX_UPLOAD_IMAGE_BYTES)?;
    let extension = source.extension().and_then(|value| value.to_str());
    let mime_type = image_mime(&data, extension)
        .ok_or_else(|| "Unsupported image. Use PNG, JPEG, or WebP.".to_string())?;
    if mime_type == "image/gif" {
        return Err(
            "GIF images are not supported as wallpaper. Use PNG, JPEG, or WebP.".to_string(),
        );
    }
    let name = source
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("dither-image")
        .chars()
        .take(120)
        .collect::<String>();
    let dir = images_dir(&app, DITHER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    let id = import_dither_bytes(&dir, &conn, &data, name, mime_type)?;
    get_dither_image(app, id)
}

fn query_dither_image_meta(conn: &Connection, dir: &Path) -> Result<Vec<DitherImageMeta>, String> {
    let mut statement = conn
        .prepare("SELECT id, name, mime_type, original_ext, created_at FROM dither_images ORDER BY created_at DESC")
        .map_err(|e| format!("list dither image meta: {e}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })
        .map_err(|e| format!("list dither image meta rows: {e}"))?;
    Ok(rows
        .filter_map(Result::ok)
        .map(
            |(id, name, mime_type, original_ext, created_at)| DitherImageMeta {
                has_original: original_ext
                    .is_some_and(|ext| dir.join(dither_original_file(&id, &ext)).is_file()),
                id,
                name,
                mime_type,
                created_at,
            },
        )
        .collect())
}

fn query_dither_images(
    dir: &Path,
    conn: &Connection,
    ids: &[String],
) -> Result<Vec<UserImage>, String> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let placeholders = ids.iter().map(|_| "?").collect::<Vec<_>>().join(",");
    let query = format!(
        "SELECT id, name, mime_type, original_ext, created_at FROM dither_images WHERE id IN ({placeholders})"
    );
    let mut statement = conn
        .prepare(&query)
        .map_err(|e| format!("get dither images: {e}"))?;
    let rows = statement
        .query_map(rusqlite::params_from_iter(ids), |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })
        .map_err(|e| format!("get dither image rows: {e}"))?;
    Ok(rows
        .filter_map(Result::ok)
        .filter_map(|(id, name, mime_type, original_ext, created_at)| {
            dither_image_from_row(id, name, mime_type, original_ext, dir)
                .ok()
                .map(|image| fill_created_at(image, created_at))
        })
        .collect())
}

#[tauri::command]
pub fn list_dither_image_meta(app: tauri::AppHandle) -> Result<Vec<DitherImageMeta>, String> {
    let dir = images_dir(&app, DITHER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    query_dither_image_meta(&conn, &dir)
}

#[tauri::command]
pub fn get_dither_images(
    app: tauri::AppHandle,
    ids: Vec<String>,
) -> Result<Vec<UserImage>, String> {
    let dir = images_dir(&app, DITHER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    query_dither_images(&dir, &conn, &ids)
}

#[tauri::command]
pub fn delete_dither_image(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let dir = images_dir(&app, DITHER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    let changed = conn
        .execute("DELETE FROM dither_images WHERE id = ?1", params![id])
        .map_err(|e| format!("delete dither image: {e}"))?;
    if changed == 0 {
        return Err("dither image not found".to_string());
    }
    let mut names = data_file_names(&id);
    names.extend(dither_original_file_names(&id));
    remove_image_files(&dir, &names);
    Ok(())
}

fn decoded_base64_upper_bound(payload: &str) -> u64 {
    // Standard base64 encodes 3 bytes into 4 characters. Trim up to two
    // canonical padding bytes so an exact-limit payload is not rejected early.
    let padding = payload
        .as_bytes()
        .iter()
        .rev()
        .take_while(|byte| **byte == b'=')
        .take(2)
        .count();
    let significant = payload.len().saturating_sub(padding);
    let extra = match significant % 4 {
        2 => 1usize,
        3 => 2,
        _ => 0,
    };
    (significant / 4).saturating_mul(3).saturating_add(extra) as u64
}

fn parse_data_url_image(data_url: &str, max_bytes: u64) -> Result<(String, Vec<u8>), String> {
    let (meta, payload) = data_url
        .split_once(',')
        .ok_or_else(|| "image must be a data URL".to_string())?;
    if !meta.starts_with("data:image/") || !meta.contains(";base64") {
        return Err("image must be a base64 data URL".to_string());
    }
    if decoded_base64_upper_bound(payload) > max_bytes {
        return Err(image_too_large_error(max_bytes));
    }
    let bytes = STANDARD
        .decode(payload)
        .map_err(|e| format!("decode image: {e}"))?;
    if bytes.is_empty() {
        return Err("Image must not be empty".to_string());
    }
    if bytes.len() as u64 > max_bytes {
        return Err(image_too_large_error(max_bytes));
    }
    let mime_type = image_mime(&bytes, None)
        .ok_or_else(|| "Unsupported image. Use PNG, JPEG, GIF, or WebP.".to_string())?;
    Ok((mime_type.to_string(), bytes))
}

#[tauri::command]
pub fn get_dither_image(app: tauri::AppHandle, id: String) -> Result<UserImage, String> {
    let dir = images_dir(&app, DITHER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    conn.query_row(
        "SELECT id, name, mime_type, original_ext, created_at FROM dither_images WHERE id = ?1",
        params![id],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, i64>(4)?,
            ))
        },
    )
    .map_err(|_| format!("dither image not found: {id}"))
    .and_then(|(id, name, mime_type, original_ext, created_at)| {
        dither_image_from_row(id, name, mime_type, original_ext, &dir)
            .map(|image| fill_created_at(image, created_at))
    })
}

#[allow(non_snake_case)]
#[tauri::command]
pub fn update_dither_image_data(
    app: tauri::AppHandle,
    id: String,
    data_url: String,
    dataUrl: Option<String>,
) -> Result<UserImage, String> {
    let payload = dataUrl.as_deref().unwrap_or(&data_url);
    if payload.trim().is_empty() {
        return Err("image must be a base64 data URL".to_string());
    }
    let (mime_type, data) = parse_data_url_image(payload, MAX_DITHER_BAKE_BYTES)?;
    let dir = images_dir(&app, DITHER_IMAGES_TABLE)?;
    let conn = open_database(&app)?;
    let changed = conn
        .execute(
            "UPDATE dither_images SET mime_type = ?2 WHERE id = ?1",
            params![id, mime_type],
        )
        .map_err(|e| format!("update dither image: {e}"))?;
    if changed == 0 {
        return Err("dither image not found".to_string());
    }
    let target = dither_data_file(&id, &mime_type);
    write_image_file(&dir, &target, &data)?;
    let stale: Vec<String> = data_file_names(&id)
        .into_iter()
        .filter(|name| *name != target)
        .collect();
    remove_image_files(&dir, &stale);
    get_dither_image(app, id)
}

pub fn read_user_image_bytes(app: &tauri::AppHandle, id: &str) -> Result<Option<Vec<u8>>, String> {
    let dir = images_dir(app, USER_IMAGES_TABLE)?;
    let conn = open_database(app)?;
    let mime_type: Option<String> = conn
        .query_row(
            "SELECT mime_type FROM user_images WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map(Some)
        .or_else(|error| match error {
            rusqlite::Error::QueryReturnedNoRows => Ok(None),
            error => Err(format!("read image row: {error}")),
        })?;
    let Some(mime_type) = mime_type else {
        return Ok(None);
    };
    let path = dir.join(format!("{id}.{}", mime_ext(&mime_type)));
    if !path.is_file() {
        return Ok(None);
    }
    match read_file_bounded(&path, MAX_UPLOAD_IMAGE_BYTES) {
        Ok(data) => Ok(Some(data)),
        Err(BoundedFileError::Empty) => Ok(Some(Vec::new())),
        Err(BoundedFileError::TooLarge) => Err(image_too_large_error(MAX_UPLOAD_IMAGE_BYTES)),
        Err(BoundedFileError::Io(error)) => Err(format!("read image file: {error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAX_IMAGE_BYTES: u64 = 256 * 1024 * 1024;

    fn temp_root(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("iluha_user_assets_{}_{}", tag, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp root");
        dir
    }

    fn png_bytes() -> Vec<u8> {
        let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
        bytes.extend_from_slice(b"pixel-data-one");
        bytes
    }

    fn jpeg_bytes() -> Vec<u8> {
        let mut bytes = b"\xff\xd8\xff".to_vec();
        bytes.extend_from_slice(b"pixel-data-two");
        bytes
    }

    #[test]
    fn detects_supported_image_signatures() {
        assert_eq!(
            image_mime(b"\x89PNG\r\n\x1a\nrest", None),
            Some("image/png")
        );
        assert_eq!(image_mime(b"\xff\xd8\xffrest", None), Some("image/jpeg"));
        assert_eq!(image_mime(b"GIF89arest", None), Some("image/gif"));
        assert_eq!(image_mime(b"RIFF0000WEBPrest", None), Some("image/webp"));
    }

    #[test]
    fn detects_known_extensions_for_small_legacy_files() {
        assert_eq!(image_mime(b"legacy", Some("PNG")), Some("image/png"));
        assert_eq!(image_mime(b"legacy", Some("jpeg")), Some("image/jpeg"));
        assert_eq!(image_mime(b"legacy", Some("webp")), Some("image/webp"));
        assert_eq!(image_mime(b"legacy", Some("txt")), None);
    }

    #[test]
    fn mime_ext_maps_the_four_supported_types() {
        assert_eq!(mime_ext("image/png"), "png");
        assert_eq!(mime_ext("image/jpeg"), "jpg");
        assert_eq!(mime_ext("image/gif"), "gif");
        assert_eq!(mime_ext("image/webp"), "webp");
        assert_eq!(mime_ext("image/other"), "img");
    }

    fn solid_png(width: u32, height: u32, pixel: [u8; 3]) -> Vec<u8> {
        let rgb = image::RgbImage::from_pixel(width, height, image::Rgb(pixel));
        let mut bytes = Vec::new();
        rgb.write_with_encoder(image::codecs::png::PngEncoder::new(&mut bytes))
            .expect("encode test png");
        bytes
    }

    fn solid_jpeg(width: u32, height: u32, pixel: [u8; 3]) -> Vec<u8> {
        let rgb = image::RgbImage::from_pixel(width, height, image::Rgb(pixel));
        let mut bytes = Vec::new();
        rgb.write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(
            &mut bytes, 90,
        ))
        .expect("encode test jpeg");
        bytes
    }

    fn png_crc32(bytes: &[u8]) -> u32 {
        let mut crc = 0xFFFF_FFFFu32;
        for &byte in bytes {
            crc ^= u32::from(byte);
            for _ in 0..8 {
                crc = if crc & 1 != 0 {
                    (crc >> 1) ^ 0xEDB8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }

    fn png_with_declared_dimensions(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = solid_png(1, 1, [10, 20, 30]);
        bytes[16..20].copy_from_slice(&width.to_be_bytes());
        bytes[20..24].copy_from_slice(&height.to_be_bytes());
        let crc = png_crc32(&bytes[12..29]);
        bytes[29..33].copy_from_slice(&crc.to_be_bytes());
        bytes
    }

    fn jpeg_with_declared_dimensions(width: u16, height: u16) -> Vec<u8> {
        let mut bytes = solid_jpeg(1, 1, [10, 20, 30]);
        let mut index = 2usize;
        while index + 3 < bytes.len() {
            if bytes[index] != 0xFF {
                index += 1;
                continue;
            }
            let marker = bytes[index + 1];
            if marker == 0xD9 || marker == 0xDA {
                break;
            }
            if (0xD0..=0xD7).contains(&marker) || marker == 0x01 {
                index += 2;
                continue;
            }
            let length = u16::from_be_bytes([bytes[index + 2], bytes[index + 3]]) as usize;
            if matches!(marker, 0xC0 | 0xC1 | 0xC2) {
                assert!(length >= 8);
                bytes[index + 5..index + 7].copy_from_slice(&height.to_be_bytes());
                bytes[index + 7..index + 9].copy_from_slice(&width.to_be_bytes());
                return bytes;
            }
            index += 2 + length;
        }
        panic!("no SOF marker in encoded jpeg");
    }

    #[test]
    fn identical_bytes_short_circuit_without_decoding() {
        let garbage = b"not an image at all";
        assert_eq!(compare_cover_bytes(garbage, garbage), Ok(CoverDiff::Same));
    }

    #[test]
    fn identical_covers_compare_same() {
        let first = solid_png(64, 64, [200, 30, 40]);
        let second = first.clone();
        assert_eq!(compare_cover_bytes(&first, &second), Ok(CoverDiff::Same));
    }

    #[test]
    fn jpeg_reencode_of_same_art_compares_same() {
        let png = solid_png(128, 96, [40, 120, 200]);
        let rgb = image::load_from_memory(&png)
            .expect("decode fixture")
            .to_rgb8();
        let mut jpeg = Vec::new();
        rgb.write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(
            &mut jpeg, 90,
        ))
        .expect("encode test jpeg");
        assert_eq!(compare_cover_bytes(&png, &jpeg), Ok(CoverDiff::Same));
    }

    #[test]
    fn different_art_compares_different() {
        let red = solid_png(64, 64, [220, 20, 20]);
        let blue = solid_png(64, 64, [20, 20, 220]);
        assert_eq!(compare_cover_bytes(&red, &blue), Ok(CoverDiff::Different));
    }

    #[test]
    fn different_aspect_ratio_compares_different() {
        let square = solid_png(64, 64, [200, 30, 40]);
        let wide = solid_png(128, 64, [200, 30, 40]);
        assert_eq!(
            compare_cover_bytes(&square, &wide),
            Ok(CoverDiff::Different)
        );
    }

    #[test]
    fn undecodable_bytes_report_error_for_fail_open_callers() {
        assert!(compare_cover_bytes(b"not an image", b"also not").is_err());
        assert!(compare_cover_bytes(b"GIF89a-one", b"GIF89a-two").is_err());
    }

    #[test]
    fn different_jpeg_art_compares_different() {
        let red = solid_jpeg(64, 64, [220, 20, 20]);
        let blue = solid_jpeg(64, 64, [20, 20, 220]);
        assert_eq!(compare_cover_bytes(&red, &blue), Ok(CoverDiff::Different));
    }

    #[test]
    fn import_writes_file_and_row_and_get_returns_path() {
        let root = temp_root("import_roundtrip");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = png_bytes();
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "cover.png".into())
            .expect("import");
        let id = content_id(&bytes);
        let image = user_image_from_row(
            id.clone(),
            "cover.png".into(),
            "image/png".into(),
            SOURCE_UPLOAD.to_string(),
            &dir,
        )
        .expect("image");
        assert!(image.path.ends_with(&format!("{id}.png")));
        assert_eq!(image.mime_type, "image/png");
        assert_eq!(image.original_path, None);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn reimporting_same_bytes_keeps_single_row_and_file() {
        let root = temp_root("dedup");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = png_bytes();
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "a.png".into()).expect("first");
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "b.png".into()).expect("second");
        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM user_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 1);
        let entries = std::fs::read_dir(&dir).expect("dir").count();
        assert_eq!(entries, 1);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn missing_file_reports_image_file_missing() {
        let root = temp_root("missing");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = png_bytes();
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "a.png".into()).expect("import");
        std::fs::remove_file(dir.join(format!("{}.png", content_id(&bytes)))).expect("remove");
        let result = user_image_from_row(
            content_id(&bytes),
            "a.png".into(),
            "image/png".into(),
            SOURCE_UPLOAD.to_string(),
            &dir,
        );
        assert_eq!(
            result.unwrap_err(),
            format!("image file missing: {}", content_id(&bytes))
        );
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn update_replaces_data_file_and_keeps_original() {
        let root = temp_root("update_dither");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(DITHER_IMAGES_TABLE);
        let bytes = png_bytes();
        let id = content_id(&bytes);
        import_image_bytes(&dir, &db, DITHER_IMAGES_TABLE, &bytes, "art.png".into())
            .expect("import");
        db.execute(
            "UPDATE dither_images SET original_ext = 'png' WHERE id = ?1",
            params![id],
        )
        .expect("original flag");
        let original = dither_original_file(&id, "png");
        write_image_file(&dir, &original, &bytes).expect("original file");

        let rebaked = jpeg_bytes();
        let (mime, data) = ("image/jpeg".to_string(), rebaked);
        remove_image_files(&dir, &data_file_names(&id));
        write_image_file(&dir, &dither_data_file(&id, &mime), &data).expect("new data");
        db.execute(
            "UPDATE dither_images SET mime_type = ?2 WHERE id = ?1",
            params![id, mime],
        )
        .expect("mime update");

        assert!(!dir.join(format!("{id}.png")).exists());
        assert!(dir.join(format!("{id}.jpg")).exists());
        assert!(dir.join(&original).exists());
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn delete_removes_every_file_variant() {
        let root = temp_root("delete_files");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(DITHER_IMAGES_TABLE);
        let bytes = png_bytes();
        let id = content_id(&bytes);
        import_image_bytes(&dir, &db, DITHER_IMAGES_TABLE, &bytes, "art.png".into())
            .expect("import");
        db.execute(
            "UPDATE dither_images SET original_ext = 'png' WHERE id = ?1",
            params![id],
        )
        .expect("original flag");
        write_image_file(&dir, &dither_original_file(&id, "png"), &bytes).expect("original file");
        assert!(dir.join(format!("{id}.png")).exists());
        assert!(dir.join(dither_original_file(&id, "png")).exists());

        db.execute("DELETE FROM dither_images WHERE id = ?1", params![id])
            .expect("row delete");
        remove_image_files(&dir, &data_file_names(&id));
        remove_image_files(
            &dir,
            &image_file_names(&id, "original", &["png", "jpg", "gif", "webp", "img"]),
        );
        assert_eq!(std::fs::read_dir(&dir).expect("dir").count(), 0);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn rewriting_dither_data_bumps_the_file_version() {
        let root = temp_root("dither_version");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(DITHER_IMAGES_TABLE);
        let bytes = png_bytes();
        let id = content_id(&bytes);
        import_dither_bytes(&dir, &db, &bytes, "art.png".into(), "image/png").expect("import");

        let before = dither_image_from_row(
            id.clone(),
            "art.png".into(),
            "image/png".into(),
            Some("png".into()),
            &dir,
        )
        .expect("before");
        std::thread::sleep(std::time::Duration::from_millis(2));
        write_image_file(&dir, &dither_data_file(&id, "image/jpeg"), &jpeg_bytes()).expect("bake");
        remove_image_files(&dir, &[dither_data_file(&id, "image/png")]);
        let after = dither_image_from_row(
            id,
            "art.png".into(),
            "image/jpeg".into(),
            Some("png".into()),
            &dir,
        )
        .expect("after");

        assert!(before.version.is_some());
        assert!(after.version.is_some());
        assert_ne!(before.version, after.version);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn reimporting_the_same_source_keeps_the_baked_data() {
        let root = temp_root("dither_reimport");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(DITHER_IMAGES_TABLE);
        let original = png_bytes();
        let id = import_dither_bytes(&dir, &db, &original, "art.png".into(), "image/png")
            .expect("import");
        let baked = jpeg_bytes();
        write_image_file(&dir, &dither_data_file(&id, "image/png"), &baked).expect("bake");

        let again = import_dither_bytes(&dir, &db, &original, "art.png".into(), "image/png")
            .expect("reimport");

        assert_eq!(again, id);
        assert_eq!(
            fs::read(dir.join(dither_data_file(&id, "image/png"))).expect("read"),
            baked
        );
        assert!(dir.join(dither_original_file(&id, "png")).is_file());
        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM dither_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 1);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn legacy_blob_schema_is_wiped_and_recreated() {
        let root = temp_root("legacy_wipe");
        let db_path = root.join("user_assets.sqlite3");
        {
            let conn = Connection::open(&db_path).expect("legacy db");
            conn.execute_batch(
                "CREATE TABLE user_images (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, mime_type TEXT NOT NULL,
                    data BLOB NOT NULL, created_at INTEGER NOT NULL
                );
                INSERT INTO user_images VALUES ('old', 'old.png', 'image/png', X'0102', 1);",
            )
            .expect("legacy schema");
        }
        let conn = open_database_at(&db_path).expect("reopened");
        let columns: Vec<String> = {
            let mut statement = conn
                .prepare("SELECT name FROM pragma_table_info('user_images')")
                .expect("pragma");
            let rows = statement
                .query_map([], |row| row.get::<_, String>(0))
                .expect("map");
            rows.filter_map(Result::ok).collect()
        };
        assert!(!columns.iter().any(|column| column == "data"));
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM user_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 0);
        let file_size = std::fs::metadata(&db_path).expect("meta").len();
        assert!(
            file_size < 64 * 1024,
            "vacuum should reclaim blob pages, got {file_size}"
        );
        drop(conn);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn legacy_dither_options_column_is_dropped() {
        let root = temp_root("dither_options_drop");
        let db_path = root.join("user_assets.sqlite3");
        {
            let conn = Connection::open(&db_path).expect("legacy db");
            conn.execute_batch(
                "CREATE TABLE dither_images (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    mime_type NOT NULL,
                    original_ext TEXT,
                    dither_options TEXT,
                    created_at INTEGER NOT NULL
                );
                INSERT INTO dither_images VALUES ('old', 'old.png', 'image/png', 'png', '{}', 1);",
            )
            .expect("legacy schema");
        }
        let conn = open_database_at(&db_path).expect("reopened");
        let columns: Vec<String> = {
            let mut statement = conn
                .prepare("SELECT name FROM pragma_table_info('dither_images')")
                .expect("pragma");
            let rows = statement
                .query_map([], |row| row.get::<_, String>(0))
                .expect("map");
            rows.filter_map(Result::ok).collect()
        };
        assert!(!columns.iter().any(|column| column == "dither_options"));
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM dither_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 1);
        drop(conn);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn accepts_png_data_urls() {
        let url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
        let (mime, bytes) = parse_data_url_image(url, MAX_IMAGE_BYTES).expect("valid png data URL");
        assert_eq!(mime, "image/png");
        assert!(bytes.starts_with(b"\x89PNG\r\n\x1a\n"));
    }

    #[test]
    fn rejects_non_image_data_urls() {
        assert!(parse_data_url_image("data:text/plain;base64,abcd", MAX_IMAGE_BYTES).is_err());
        assert!(parse_data_url_image("data:image/png,abcd", MAX_IMAGE_BYTES).is_err());
        assert!(parse_data_url_image("not-a-data-url", MAX_IMAGE_BYTES).is_err());
        assert!(parse_data_url_image("data:image/png;base64,!!!", MAX_IMAGE_BYTES).is_err());
        assert!(parse_data_url_image("data:image/png;base64,", MAX_IMAGE_BYTES).is_err());
        assert!(parse_data_url_image("data:image/png;base64,aGVsbG8=", MAX_IMAGE_BYTES).is_err());
    }

    #[test]
    fn data_url_precheck_rejects_oversized_payloads_before_decoding() {
        let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
        bytes.extend_from_slice(&[0u8; 32]);
        let url = format!("data:image/png;base64,{}", STANDARD.encode(&bytes));
        let exact = bytes.len() as u64;
        assert!(parse_data_url_image(&url, exact).is_ok());
        let over = parse_data_url_image(&url, exact - 1).unwrap_err();
        assert!(
            over.contains("Image must be smaller than"),
            "unexpected error: {over}"
        );

        // An oversized invalid payload is rejected by the length check before
        // base64 decode; a decoder failure would start with "decode image:".
        let invalid = format!("data:image/png;base64,{}", "!".repeat(1024));
        let too_big = parse_data_url_image(&invalid, 16).unwrap_err();
        assert!(
            too_big.contains("Image must be smaller than"),
            "unexpected error: {too_big}"
        );
        let small_invalid = parse_data_url_image("data:image/png;base64,!!!", 16).unwrap_err();
        assert!(
            small_invalid.starts_with("decode image:"),
            "unexpected error: {small_invalid}"
        );

        // Canonical padding must not cause a false rejection at the boundary.
        let padded = format!("data:image/png;base64,{}", STANDARD.encode([1u8]));
        let unsupported = parse_data_url_image(&padded, 1).unwrap_err();
        assert!(
            unsupported.starts_with("Unsupported image"),
            "unexpected error: {unsupported}"
        );
        let padded_over = parse_data_url_image(&padded, 0).unwrap_err();
        assert!(
            padded_over.contains("Image must be smaller than"),
            "unexpected error: {padded_over}"
        );
    }

    #[test]
    fn bounded_file_reader_enforces_exact_limit_and_detects_growth() {
        let root = temp_root("bounded_file");
        let exact_path = root.join("exact.bin");
        std::fs::write(&exact_path, vec![7u8; 64]).expect("write exact");
        assert_eq!(read_file_bounded(&exact_path, 64).expect("exact").len(), 64);
        assert!(matches!(
            read_file_bounded(&exact_path, 63),
            Err(BoundedFileError::TooLarge)
        ));

        let empty_path = root.join("empty.bin");
        std::fs::write(&empty_path, b"").expect("write empty");
        assert!(matches!(
            read_file_bounded(&empty_path, 8),
            Err(BoundedFileError::Empty)
        ));

        let grow_path = root.join("grow.bin");
        std::fs::write(&grow_path, b"seed").expect("write seed");
        let mut file = fs::File::open(&grow_path).expect("open seed");
        let snapshot = file.metadata().expect("metadata snapshot");
        {
            use std::io::Write as _;
            let mut append = fs::OpenOptions::new()
                .append(true)
                .open(&grow_path)
                .expect("open append");
            append.write_all(&[b'x'; 32]).expect("append growth");
        }
        assert!(matches!(
            read_file_handle_bounded(&mut file, &snapshot, 16),
            Err(BoundedFileError::TooLarge)
        ));
        drop(file);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn bounded_decode_rejects_oversized_png_dimensions_and_memory() {
        let huge_dimensions = png_with_declared_dimensions(40_000, 1);
        let error = decode_image_bounded(&huge_dimensions).expect_err("dimension limit");
        assert!(matches!(error, image::ImageError::Limits(_)), "{error}");
        let thumb = make_thumb336(&huge_dimensions);
        assert!(thumb.is_none());

        // 20000x20000 RGB needs ~1.2 GiB decoded, above the 256 MiB budget.
        let huge_alloc = png_with_declared_dimensions(20_000, 20_000);
        let error = decode_image_bounded(&huge_alloc).expect_err("allocation limit");
        assert!(matches!(error, image::ImageError::Limits(_)), "{error}");
    }

    #[test]
    fn bounded_decode_rejects_oversized_jpeg_dimensions_and_memory() {
        let huge_dimensions = jpeg_with_declared_dimensions(40_000, 1);
        let error = decode_image_bounded(&huge_dimensions).expect_err("dimension limit");
        assert!(matches!(error, image::ImageError::Limits(_)), "{error}");
        let thumb = make_thumb336(&huge_dimensions);
        assert!(thumb.is_none());

        let huge_alloc = jpeg_with_declared_dimensions(20_000, 20_000);
        let error = decode_image_bounded(&huge_alloc).expect_err("allocation limit");
        assert!(matches!(error, image::ImageError::Limits(_)), "{error}");
    }

    #[test]
    fn bounded_decode_still_accepts_normal_png_and_jpeg() {
        let png = solid_png(17, 9, [1, 2, 3]);
        let jpeg = solid_jpeg(17, 9, [1, 2, 3]);
        let decoded_png = decode_image_bounded(&png).expect("png");
        let decoded_jpeg = decode_image_bounded(&jpeg).expect("jpeg");
        assert_eq!((decoded_png.width(), decoded_png.height()), (17, 9));
        assert_eq!((decoded_jpeg.width(), decoded_jpeg.height()), (17, 9));
    }

    #[test]
    fn baked_frames_allow_more_than_the_upload_limit() {
        use base64::Engine as _;
        let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
        bytes.resize(MAX_IMAGE_BYTES as usize + 1, 0);
        let url = format!("data:image/png;base64,{}", STANDARD.encode(&bytes));

        assert!(parse_data_url_image(&url, MAX_IMAGE_BYTES).is_err());
        let (mime, decoded) =
            parse_data_url_image(&url, MAX_DITHER_BAKE_BYTES).expect("bake accepted");
        assert_eq!(mime, "image/png");
        assert_eq!(decoded.len(), bytes.len());
        let exact = bytes.len() as u64;
        assert!(parse_data_url_image(&url, exact).is_ok());
        assert!(parse_data_url_image(&url, exact - 1).is_err());
    }

    fn insert_remote_row(db: &Connection, dir: &Path, n: u8, created_at: i64) -> String {
        let mut bytes = png_bytes();
        bytes.extend_from_slice(&[n]);
        let id = content_id(&bytes);
        write_image_file(dir, &format!("{id}.png"), &bytes).expect("write");
        db.execute(
            "INSERT INTO remote_images (id, name, mime_type, created_at, url) VALUES (?1, 'n', 'image/png', ?2, ?3)",
            params![id, created_at, format!("https://img/{n}.jpg")],
        )
        .expect("insert");
        id
    }

    #[test]
    fn remote_cache_lookup_hits_by_url_and_ignores_missing_files() {
        let root = temp_root("remote_lookup");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(REMOTE_IMAGES_TABLE);
        let id = insert_remote_row(&db, &dir, 7, 1);
        let hit = lookup_remote_image(&dir, &db, "https://img/7.jpg").expect("hit");
        assert_eq!(hit.id, id);
        assert!(lookup_remote_image(&dir, &db, "https://img/other.jpg").is_none());
        db.execute(
            "INSERT INTO remote_images (id, name, mime_type, created_at, url) VALUES ('dead', 'n', 'image/png', 2, 'https://img/dead.jpg')",
            [],
        )
        .expect("insert");
        assert!(lookup_remote_image(&dir, &db, "https://img/dead.jpg").is_none());
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn remote_cache_evicts_oldest_rows_and_files() {
        let root = temp_root("remote_evict");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(REMOTE_IMAGES_TABLE);
        let mut ids = Vec::with_capacity(64);
        for n in 0..4u8 {
            ids.push(insert_remote_row(&db, &dir, n, i64::from(n)));
        }
        evict_remote_image_cache(&dir, &db, 2).expect("evict");
        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM remote_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 2);
        for (n, id) in ids.iter().enumerate() {
            let kept = n >= 2;
            let rows: i64 = db
                .query_row(
                    "SELECT COUNT(*) FROM remote_images WHERE id = ?1",
                    params![id],
                    |row| row.get(0),
                )
                .expect("count row");
            assert_eq!(rows, i64::from(kept));
            assert_eq!(dir.join(format!("{id}.png")).is_file(), kept);
        }
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn remote_stats_count_rows_and_count_orphan_files_in_bytes() {
        let root = temp_root("remote_stats");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(REMOTE_IMAGES_TABLE);
        insert_remote_row(&db, &dir, 1, 1);
        insert_remote_row(&db, &dir, 2, 2);
        std::fs::write(dir.join("orphan.png"), b"orphan-bytes").expect("write");
        let stats = remote_image_stats(&dir, &db).expect("stats");
        assert_eq!(stats.count, 2);
        let expected: u64 = std::fs::read_dir(&dir)
            .expect("read dir")
            .flatten()
            .filter_map(|e| e.metadata().ok())
            .filter(std::fs::Metadata::is_file)
            .map(|m| m.len())
            .sum();
        assert_eq!(stats.bytes, expected);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn remote_clear_removes_all_rows_and_files_but_keeps_other_files() {
        let root = temp_root("remote_clear");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(REMOTE_IMAGES_TABLE);
        let mut ids = Vec::with_capacity(64);
        for n in 0..3u8 {
            ids.push(insert_remote_row(&db, &dir, n, i64::from(n)));
        }
        let cleared = clear_remote_images(&dir, &db).expect("clear");
        assert_eq!(cleared, 3);
        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM remote_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 0);
        for id in &ids {
            assert!(!dir.join(format!("{id}.png")).exists());
        }
        assert!(dir.exists());
        assert_eq!(clear_remote_images(&dir, &db).expect("clear again"), 0);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }
    fn real_png_bytes(width: u32, height: u32) -> Vec<u8> {
        let img = image::RgbImage::from_fn(width, height, |x, y| {
            image::Rgb([(x % 256) as u8, (y % 256) as u8, 128])
        });
        let mut cursor = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgb8(img)
            .write_to(&mut cursor, image::ImageFormat::Png)
            .expect("encode png");
        cursor.into_inner()
    }

    fn real_jpeg_bytes(width: u32, height: u32) -> Vec<u8> {
        let img = image::RgbImage::from_fn(width, height, |x, y| {
            image::Rgb([(y % 256) as u8, (x % 256) as u8, 64])
        });
        let mut cursor = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgb8(img)
            .write_to(&mut cursor, image::ImageFormat::Jpeg)
            .expect("encode jpeg");
        cursor.into_inner()
    }

    fn thumb_dims(bytes: &[u8]) -> (u32, u32) {
        let img = image::load_from_memory(bytes).expect("decode thumb");
        (img.width(), img.height())
    }

    #[test]
    fn thumb_id_prefixes_once() {
        let expected = format!("{THUMB_PREFIX}v{THUMB_GENERATOR_VERSION}_abc123");
        assert_eq!(thumb_id("abc123"), expected);
        // A versioned id is already a thumb id: it must not gain another prefix.
        assert_eq!(thumb_id(&expected), expected);
        // The unversioned name must never be produced again, otherwise a
        // generator change would keep serving files made by the old one.
        assert_ne!(thumb_id("abc123"), "t336_abc123");
    }

    #[test]
    fn make_thumb336_keeps_small_png_dimensions_as_jpeg() {
        let thumb = make_thumb336(&real_png_bytes(100, 60)).expect("thumb");
        assert_eq!(&thumb[0..3], &[0xFF, 0xD8, 0xFF]);
        assert_eq!(thumb_dims(&thumb), (100, 60));
    }

    #[test]
    fn make_thumb336_resizes_wide_jpeg_to_336() {
        let thumb = make_thumb336(&real_jpeg_bytes(800, 400)).expect("thumb");
        assert_eq!(&thumb[0..3], &[0xFF, 0xD8, 0xFF]);
        assert_eq!(thumb_dims(&thumb), (336, 168));
    }

    #[test]
    fn make_thumb336_rejects_gif_and_garbage() {
        assert!(make_thumb336(b"GIF89a\x01\x00\x01\x00\x80\x00\x00").is_none());
        assert!(make_thumb336(b"definitely not image bytes").is_none());
    }

    #[test]
    fn make_thumb336_with_cancel_returns_none_when_cancelled() {
        let bytes = real_png_bytes(100, 60);
        let cancelled = tokio_util::sync::CancellationToken::new();
        cancelled.cancel();
        assert!(make_thumb336_with_cancel(&bytes, &cancelled).is_none());

        let live = tokio_util::sync::CancellationToken::new();
        let thumb = make_thumb336_with_cancel(&bytes, &live).expect("thumb");
        assert_eq!(&thumb[0..3], &[0xFF, 0xD8, 0xFF]);
    }

    #[test]
    fn store_plus_prefer_roundtrip_serves_thumb() {
        let root = temp_root("thumb_roundtrip");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = real_png_bytes(800, 400);
        let id = content_id(&bytes);
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "wide.png".into())
            .expect("import");
        ensure_thumb(&db, &dir, &id, "wide.png", &bytes, SOURCE_UPLOAD);
        let tid = thumb_id(&id);
        assert!(dir.join(format!("{tid}.jpg")).is_file());
        let served = load_user_image(&db, &dir, &id).expect("load");
        assert_eq!(served.id, id);
        assert!(served.path.ends_with(&format!("{tid}.jpg")));
        assert_eq!(served.mime_type, "image/jpeg");
        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM user_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 2);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn read_repair_creates_missing_thumb_for_legacy_row() {
        let root = temp_root("thumb_repair");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = real_jpeg_bytes(200, 100);
        let id = content_id(&bytes);
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "legacy.jpg".into())
            .expect("import");
        let tid = thumb_id(&id);
        assert!(!dir.join(format!("{tid}.jpg")).exists());
        let served = load_user_image(&db, &dir, &id).expect("load");
        assert!(served.path.ends_with(&format!("{tid}.jpg")));
        assert!(dir.join(format!("{tid}.jpg")).is_file());
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn thumbnail_repair_does_not_restore_deleted_image() {
        let root = temp_root("thumb_deleted_repair");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = real_jpeg_bytes(200, 100);
        let id = content_id(&bytes);
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "legacy.jpg".into())
            .expect("import");
        remove_user_image(&db, &dir, &id).expect("delete");

        ensure_thumb(&db, &dir, &id, "legacy.jpg", &bytes, SOURCE_UPLOAD);

        let tid = thumb_id(&id);
        let thumb_exists = dir.join(format!("{tid}.jpg")).is_file();
        let row_exists = user_image_row_exists(&db, &tid).expect("thumbnail row");
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
        assert!(!thumb_exists);
        assert!(!row_exists);
    }

    #[test]
    fn delete_removes_image_and_thumb_files_and_rows() {
        let root = temp_root("thumb_delete");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = real_png_bytes(400, 300);
        let id = content_id(&bytes);
        import_image_bytes(&dir, &db, USER_IMAGES_TABLE, &bytes, "art.png".into()).expect("import");
        ensure_thumb(&db, &dir, &id, "art.png", &bytes, SOURCE_UPLOAD);
        let tid = thumb_id(&id);
        assert!(dir.join(format!("{id}.png")).is_file());
        assert!(dir.join(format!("{tid}.jpg")).is_file());
        remove_user_image(&db, &dir, &id).expect("delete");
        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM user_images", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 0);
        assert_eq!(std::fs::read_dir(&dir).expect("dir").count(), 0);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    fn image_source(db: &Connection, id: &str) -> String {
        db.query_row(
            "SELECT source FROM user_images WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .expect("source row")
    }

    #[test]
    fn source_migration_backfills_uploads_and_remote_covers() {
        let root = temp_root("source_migrate");
        let db_path = root.join("user_assets.sqlite3");
        {
            let conn = Connection::open(&db_path).expect("legacy db");
            conn.execute_batch(
                "CREATE TABLE user_images (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, mime_type TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                );
                INSERT INTO user_images VALUES ('up1', 'my-icon.png', 'image/png', 1);
                INSERT INTO user_images VALUES ('c1', 'collection-cover', 'image/jpeg', 2);
                INSERT INTO user_images VALUES ('r1', 'remote-cover', 'image/jpeg', 3);",
            )
            .expect("legacy rows");
        }
        let conn = open_database_at(&db_path).expect("reopened");
        assert_eq!(image_source(&conn, "up1"), SOURCE_UPLOAD);
        assert_eq!(image_source(&conn, "c1"), SOURCE_REMOTE);
        assert_eq!(image_source(&conn, "r1"), SOURCE_REMOTE);
        drop(conn);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn explicit_upload_wins_over_cache_for_same_bytes() {
        let root = temp_root("source_wins");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = png_bytes();
        let id = content_id(&bytes);
        // Mirrors download_remote_image: a fresh row is marked remote unconditionally.
        let fresh = !user_image_row_exists(&db, &id).expect("row check");
        assert!(fresh);
        import_image_bytes(
            &dir,
            &db,
            USER_IMAGES_TABLE,
            &bytes,
            "collection-cover".into(),
        )
        .expect("cache import");
        record_user_image_source(&db, &id, SOURCE_REMOTE, fresh).expect("mark remote");
        assert_eq!(image_source(&db, &id), SOURCE_REMOTE);
        // Mirrors import_user_image: an explicit upload always wins.
        record_user_image_source(&db, &id, SOURCE_UPLOAD, false).expect("mark upload");
        assert_eq!(image_source(&db, &id), SOURCE_UPLOAD);
        // Mirrors download_remote_image on an existing row: no downgrade to cache.
        record_user_image_source(&db, &id, SOURCE_REMOTE, false).expect("mark remote again");
        assert_eq!(image_source(&db, &id), SOURCE_UPLOAD);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn thumb_inherits_parent_source() {
        let root = temp_root("thumb_source");
        let db = open_database_at(&root.join("user_assets.sqlite3")).expect("db");
        let dir = root.join("images").join(USER_IMAGES_TABLE);
        let bytes = real_png_bytes(400, 300);
        let id = content_id(&bytes);
        import_image_bytes(
            &dir,
            &db,
            USER_IMAGES_TABLE,
            &bytes,
            "collection-cover".into(),
        )
        .expect("import");
        record_user_image_source(&db, &id, SOURCE_REMOTE, true).expect("mark remote");
        ensure_thumb(&db, &dir, &id, "collection-cover", &bytes, SOURCE_REMOTE);
        assert_eq!(image_source(&db, &thumb_id(&id)), SOURCE_REMOTE);
        drop(db);
        std::fs::remove_dir_all(&root).expect("cleanup");
    }
}
