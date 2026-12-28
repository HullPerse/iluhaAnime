use serde::Serialize;

#[derive(Clone, Serialize)]
pub(crate) struct DownloadProgress {
    pub(crate) downloaded: u64,
    pub(crate) total: u64,
    pub(crate) stage: String,
}
