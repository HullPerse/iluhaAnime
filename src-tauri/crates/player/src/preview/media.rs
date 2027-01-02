use super::error::PreviewError;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SeekMode {
    Exact,
    Keyframe,
}

impl SeekMode {
    pub fn as_arg(self) -> &'static str {
        match self {
            Self::Exact => "absolute+exact",
            Self::Keyframe => "absolute+keyframes",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct MediaStamp {
    pub path: String,
    pub len: u64,
    pub modified_ns: u64,
}

impl MediaStamp {
    pub fn from_path(path: &Path) -> Result<Self, PreviewError> {
        let resolved = resolve_path(path);
        let metadata = std::fs::metadata(&resolved)?;
        let modified_ns = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |duration| {
                u64::try_from(duration.as_nanos()).unwrap_or(u64::MAX)
            });
        Ok(Self {
            path: resolved.to_string_lossy().into_owned(),
            len: metadata.len(),
            modified_ns,
        })
    }

    pub fn resolved_path(&self) -> PathBuf {
        PathBuf::from(&self.path)
    }

    /// Re-reads the filesystem metadata and verifies that the file still has
    /// the exact identity (canonical path, length and modification time) that
    /// was captured when the request was issued.
    pub fn revalidate(&self) -> Result<(), PreviewError> {
        let current = Self::from_path(Path::new(&self.path))?;
        if &current == self {
            Ok(())
        } else {
            Err(PreviewError::SourceChanged(format!(
                "{} changed since the request was queued (len {} -> {}, mtime {} -> {})",
                self.path, self.len, current.len, self.modified_ns, current.modified_ns
            )))
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct FrameKey {
    pub media: MediaStamp,
    pub bucket_ms: u64,
    pub mode: SeekMode,
}

impl FrameKey {
    pub fn new(media: MediaStamp, time_secs: f64, bucket_ms: u64, mode: SeekMode) -> Self {
        Self {
            media,
            bucket_ms: quantize_ms(time_secs, bucket_ms),
            mode,
        }
    }

    pub fn time_secs(&self) -> f64 {
        self.bucket_ms as f64 / 1000.0
    }
}

pub fn quantize_ms(time_secs: f64, bucket_ms: u64) -> u64 {
    let bucket = bucket_ms.max(1);
    let ms = (time_secs.max(0.0) * 1000.0) as u64;
    (ms / bucket) * bucket
}

pub fn resolve_path(path: &Path) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

pub fn fit_preview_size(source_width: u32, source_height: u32, max_width: u32) -> (u32, u32) {
    if source_width == 0 || source_height == 0 || max_width == 0 {
        return (max_width.max(2), 180);
    }
    let width = max_width.min(source_width.max(2));
    let height = (width as f64 * f64::from(source_height) / f64::from(source_width) / 2.0)
        .round()
        .max(1.0) as u32
        * 2;
    (width, height)
}
