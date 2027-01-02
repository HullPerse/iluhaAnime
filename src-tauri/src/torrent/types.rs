use serde::{Deserialize, Serialize};
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FilePriority {
    DoNotDownload,
    Normal,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FileOrder {
    #[default]
    List,
    Torrent,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct TorrentLimits {
    #[serde(rename = "downloadBps")]
    pub download_bps: Option<u32>,
    #[serde(rename = "uploadBps")]
    pub upload_bps: Option<u32>,
}

#[derive(Serialize, Clone, Debug)]
pub struct TorrentCheckResult {
    pub id: usize,
    pub missing: Vec<String>,
    pub size_mismatch: Vec<String>,
    pub ok: usize,
    pub total: usize,
}

#[derive(Serialize, Clone, Debug)]
pub struct TorrentResumeResult {
    pub id: usize,
    pub rechecked: bool,
    pub check: Option<TorrentCheckResult>,
}

#[derive(Serialize, Clone, Debug)]
pub struct TorrentDiagPeer {
    pub addr: String,
    pub state: String,
    pub client_name: Option<String>,
    pub conn_kind: Option<String>,
    pub country: Option<String>,
    pub down_bytes: u64,
    pub up_bytes: u64,
    pub errors: u32,
}

#[derive(Serialize, Clone, Debug)]
pub struct TorrentDiagnostics {
    pub id: usize,
    pub peers: Vec<TorrentDiagPeer>,
    pub trackers: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct DhtStatus {
    pub nodes_v4: usize,
    pub nodes_v6: usize,
    pub pending: usize,
}

#[derive(Serialize, Clone, Debug)]
pub struct TorrentFileInfo {
    pub index: usize,
    pub name: String,
    pub size: u64,
    pub progress_bytes: u64,
    pub on_disk_bytes: u64,
    pub completed: bool,
    pub selected: bool,
    pub priority: FilePriority,
    pub exists: bool,
}

pub(crate) const PAYLOAD_MOVED_EVENT: &str = "player-torrent-payload-moved";

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct PayloadMove {
    pub from: std::path::PathBuf,
    pub to: std::path::PathBuf,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct TorrentPayloadMoved {
    pub id: usize,
    pub info_hash: String,
    pub detached: bool,
    pub files: Vec<PayloadMove>,
}

#[derive(Serialize, Clone, Debug)]
pub struct TorrentInfoResult {
    pub id: usize,
    pub name: String,
    pub files: Vec<TorrentFileInfo>,
    pub conflicting_files: Vec<String>,
    pub has_common_folder: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct CreatedTorrent {
    pub id: usize,
    pub name: String,
    pub info_hash: String,
    pub torrent_path: String,
    pub file_count: usize,
}

#[allow(clippy::struct_excessive_bools)]
#[derive(Serialize, Clone, Debug)]
pub struct TorrentInfo {
    pub id: usize,
    pub name: String,
    pub info_hash: String,
    pub total_bytes: u64,
    pub progress_bytes: u64,
    pub uploaded_bytes: u64,
    pub share_ratio: f64,
    pub download_speed: f64,
    pub upload_speed: f64,
    pub peers_connected: usize,
    pub progress: f64,
    pub state: String,
    pub eta_secs: Option<f64>,
    pub finished: bool,
    pub error: Option<String>,
    pub save_dir: String,
    pub sequential_download: bool,
    pub sequential_file: Option<usize>,
    pub download_order: Vec<usize>,
    pub missing_files: bool,
    pub external_changes: bool,
    pub external_changed_files: Vec<String>,
    /// The payload currently being hashed during an initial check, if any.
    pub checking_file: Option<String>,
    /// `None` on platforms without sparse files to report.
    pub disk_sparse: Option<bool>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TorrentOrigin {
    pub source: String,
    pub url: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PartialLeftoverFile {
    pub name: String,
    pub size: u64,
    pub on_disk_bytes: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct PartialLeftover {
    pub info_hash: String,
    pub name: String,
    pub save_dir: String,
    pub files: Vec<PartialLeftoverFile>,
    pub removed_at: i64,
}

const fn default_true() -> bool {
    true
}

#[allow(clippy::struct_excessive_bools)]
#[derive(Serialize, Deserialize, Clone)]
pub struct SessionConfig {
    pub fastresume: bool,
    #[serde(rename = "ipv4Only")]
    pub ipv4_only: bool,
    #[serde(rename = "peerConnectTimeout")]
    pub peer_connect_timeout_secs: u64,
    #[serde(rename = "peerReadWriteTimeout")]
    pub peer_read_write_timeout_secs: u64,
    #[serde(rename = "listenPort")]
    pub listen_port: u16,
    #[serde(rename = "enableUpnp")]
    pub enable_upnp: bool,
    #[serde(default = "default_true", rename = "dhtEnabled")]
    pub dht_enabled: bool,
    #[serde(rename = "disablePersistence")]
    pub disable_persistence: bool,
    #[serde(default, rename = "fileOrder")]
    pub file_order: FileOrder,
}

impl Default for SessionConfig {
    fn default() -> Self {
        Self {
            fastresume: true,
            ipv4_only: false,
            peer_connect_timeout_secs: 10,
            peer_read_write_timeout_secs: 30,
            listen_port: 0,
            enable_upnp: true,
            dht_enabled: true,
            disable_persistence: false,
            file_order: FileOrder::default(),
        }
    }
}
