use super::error::PreviewError;
use super::gpu::GpuTexture;
use super::media::SeekMode;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::AtomicU64;
use std::time::Duration;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Hwdec {
    D3d11va,
    Software,
}

impl Hwdec {
    pub fn as_arg(self) -> &'static str {
        match self {
            Self::D3d11va => "d3d11va",
            Self::Software => "no",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Renderer {
    GpuNext,
    Gpu,
}

impl Renderer {
    pub fn as_arg(self) -> &'static str {
        match self {
            Self::GpuNext => "gpu-next",
            Self::Gpu => "gpu",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ProducerConfig {
    pub dll_path: PathBuf,
    pub hwdec: Hwdec,
    pub renderer: Renderer,
    pub max_width: u32,
    pub decode_threads: i32,
    pub timeout: Duration,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MediaInfo {
    pub path: String,
    pub duration_secs: f64,
    pub fps: f64,
    pub source_width: u32,
    pub source_height: u32,
    pub preview_width: u32,
    pub preview_height: u32,
    pub hwdec_current: String,
    pub video_codec: String,
}

pub struct GrabbedFrame {
    pub requested_secs: f64,
    pub pts_secs: Option<f64>,
    pub width: u32,
    pub height: u32,
    pub grab_ms: f64,
    pub gpu: Option<GpuTexture>,
}

pub enum GrabOutcome {
    Frame(GrabbedFrame),
    Cancelled,
}

pub type CancelFlag = Arc<AtomicU64>;

pub trait FrameProducer: Send {
    fn open(&mut self, path: &Path) -> Result<MediaInfo, PreviewError>;
    /// Open a source and stop waiting when `cancel` no longer equals `token`.
    /// Producers that cannot interrupt an open may keep the default behavior.
    fn open_cancellable(
        &mut self,
        path: &Path,
        token: u64,
        cancel: &CancelFlag,
    ) -> Result<MediaInfo, PreviewError> {
        let _ = (token, cancel);
        self.open(path)
    }
    fn info(&self) -> Option<&MediaInfo>;
    fn grab(
        &mut self,
        target_secs: f64,
        mode: SeekMode,
        generation: u64,
        cancel: &CancelFlag,
    ) -> Result<GrabOutcome, PreviewError>;
    fn close(&mut self);
    fn is_open(&self) -> bool;
}
