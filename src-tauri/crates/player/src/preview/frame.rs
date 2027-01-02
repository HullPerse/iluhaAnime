use super::error::PreviewError;
use super::gpu::{GpuTexture, ImportedTexture};
use super::media::{FrameKey, SeekMode};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::sync::Arc;
use windows::Win32::Graphics::Direct3D11::ID3D11Device;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FrameMeta {
    pub bucket_ms: u64,
    pub requested_secs: f64,
    pub pts_secs: Option<f64>,
    pub width: u32,
    pub height: u32,
    pub grab_ms: f64,
    pub seek_mode: SeekMode,
    pub has_gpu_texture: bool,
}

pub struct PreviewFrame {
    pub key: FrameKey,
    pub requested_secs: f64,
    pub pts_secs: Option<f64>,
    pub width: u32,
    pub height: u32,
    pub grab_ms: f64,
    pub gpu: Option<GpuTexture>,
}

impl PreviewFrame {
    pub fn byte_size(&self) -> usize {
        (self.width as usize)
            .saturating_mul(self.height as usize)
            .saturating_mul(4)
    }

    pub fn texture(&self) -> Option<&GpuTexture> {
        self.gpu.as_ref()
    }

    pub fn readback_rgba(&self) -> Result<Vec<u8>, PreviewError> {
        let texture = self
            .gpu
            .as_ref()
            .ok_or_else(|| PreviewError::D3d("frame has no GPU texture".to_owned()))?;
        texture.readback_rgba()
    }

    /// Imports the frame texture into the UI device and keeps this whole
    /// frame (texture, shared handle, producer D3D device) alive until the
    /// returned `ImportedTexture` is dropped. Consumers must hold this lease
    /// while presenting the preview; the worker is free to clear its cache and
    /// latest delivery at any time.
    pub fn import_texture(
        self: &Arc<Self>,
        device: &ID3D11Device,
    ) -> Result<ImportedTexture, PreviewError> {
        let texture = self
            .gpu
            .as_ref()
            .ok_or_else(|| PreviewError::D3d("frame has no GPU texture".to_owned()))?;
        texture.import_with_owner(
            device,
            Some(Arc::clone(self) as Arc<dyn std::any::Any + Send + Sync>),
        )
    }

    pub fn meta(&self) -> FrameMeta {
        FrameMeta {
            bucket_ms: self.key.bucket_ms,
            requested_secs: self.requested_secs,
            pts_secs: self.pts_secs,
            width: self.width,
            height: self.height,
            grab_ms: self.grab_ms,
            seek_mode: self.key.mode,
            has_gpu_texture: self.gpu.is_some(),
        }
    }

    pub fn meta_arc(self: &Arc<Self>) -> Arc<FrameMeta> {
        Arc::new(self.meta())
    }
}

impl fmt::Debug for PreviewFrame {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PreviewFrame")
            .field("key", &self.key)
            .field("requested_secs", &self.requested_secs)
            .field("pts_secs", &self.pts_secs)
            .field("width", &self.width)
            .field("height", &self.height)
            .field("grab_ms", &self.grab_ms)
            .field("has_gpu_texture", &self.gpu.is_some())
            .finish()
    }
}
