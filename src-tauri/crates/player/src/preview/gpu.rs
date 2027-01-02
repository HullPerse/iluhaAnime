use super::error::PreviewError;
use std::ffi::c_void;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};
use std::sync::Arc;
use windows::Win32::Foundation::{HANDLE, HMODULE};
use windows::Win32::Graphics::Direct3D::{D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_UNKNOWN};
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_R8G8B8A8_UNORM, DXGI_SAMPLE_DESC};
use windows::Win32::Graphics::Dxgi::{
    DXGI_MEMORY_SEGMENT_GROUP_LOCAL, DXGI_QUERY_VIDEO_MEMORY_INFO, DXGI_SHARED_RESOURCE_READ,
    DXGI_SHARED_RESOURCE_WRITE, IDXGIAdapter, IDXGIAdapter3, IDXGIDevice, IDXGIKeyedMutex,
    IDXGIResource1,
};
use windows::core::Interface;

const PRODUCER_KEY: u64 = 0;
const FRAME_READY_KEY: u64 = 1;
/// Bounded wait for the keyed mutex so a protocol bug or a lost device
/// surfaces as an error instead of hanging the preview worker forever.
const ACQUIRE_TIMEOUT_MS: u32 = 500;

pub struct GpuContext {
    device: ID3D11Device,
    immediate: ID3D11DeviceContext,
    adapter: Option<IDXGIAdapter3>,
    display_device: Option<ID3D11Device>,
}

impl GpuContext {
    pub fn new(display_device: Option<ID3D11Device>) -> Result<Arc<Self>, PreviewError> {
        let display_adapter = display_device
            .as_ref()
            .map(|device| unsafe { device.cast::<IDXGIDevice>()?.GetAdapter() })
            .transpose()?;
        let (adapter, driver) = match &display_adapter {
            Some(adapter) => (Some(adapter), D3D_DRIVER_TYPE_UNKNOWN),
            None => (None::<&IDXGIAdapter>, D3D_DRIVER_TYPE_HARDWARE),
        };
        let (mut device, mut immediate) = (None, None);
        unsafe {
            D3D11CreateDevice(
                adapter,
                driver,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                Some(&mut immediate),
            )?;
        }
        let device = device.ok_or_else(|| PreviewError::D3d("D3D11 device is null".to_owned()))?;
        let immediate = immediate
            .ok_or_else(|| PreviewError::D3d("D3D11 immediate context is null".to_owned()))?;
        let adapter = (|| {
            let dxgi: IDXGIDevice = device.cast().ok()?;
            let adapter = unsafe { dxgi.GetAdapter().ok()? };
            adapter.cast::<IDXGIAdapter3>().ok()
        })();
        Ok(Arc::new(Self {
            device,
            immediate,
            adapter,
            display_device,
        }))
    }

    pub fn device(&self) -> &ID3D11Device {
        &self.device
    }

    pub fn immediate(&self) -> &ID3D11DeviceContext {
        &self.immediate
    }

    pub fn video_memory_usage(&self) -> Option<u64> {
        let adapter = self.adapter.as_ref()?;
        let mut info = DXGI_QUERY_VIDEO_MEMORY_INFO::default();
        unsafe {
            adapter
                .QueryVideoMemoryInfo(0, DXGI_MEMORY_SEGMENT_GROUP_LOCAL, &mut info)
                .ok()?;
        }
        Some(info.CurrentUsage)
    }

    fn allocation_device(&self) -> &ID3D11Device {
        self.display_device.as_ref().unwrap_or(&self.device)
    }

    pub fn create_texture(
        &self,
        width: u32,
        height: u32,
        staging: bool,
    ) -> Result<ID3D11Texture2D, PreviewError> {
        let desc = if staging {
            D3D11_TEXTURE2D_DESC {
                Width: width,
                Height: height,
                MipLevels: 1,
                ArraySize: 1,
                Format: DXGI_FORMAT_R8G8B8A8_UNORM,
                SampleDesc: DXGI_SAMPLE_DESC {
                    Count: 1,
                    Quality: 0,
                },
                Usage: D3D11_USAGE_STAGING,
                BindFlags: 0,
                CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
                MiscFlags: 0,
            }
        } else {
            D3D11_TEXTURE2D_DESC {
                Width: width,
                Height: height,
                MipLevels: 1,
                ArraySize: 1,
                Format: DXGI_FORMAT_R8G8B8A8_UNORM,
                SampleDesc: DXGI_SAMPLE_DESC {
                    Count: 1,
                    Quality: 0,
                },
                Usage: D3D11_USAGE_DEFAULT,
                BindFlags: (D3D11_BIND_RENDER_TARGET
                    | D3D11_BIND_SHADER_RESOURCE
                    | D3D11_BIND_UNORDERED_ACCESS)
                    .0 as u32,
                CPUAccessFlags: 0,
                MiscFlags: (D3D11_RESOURCE_MISC_SHARED_NTHANDLE.0
                    | D3D11_RESOURCE_MISC_SHARED_KEYEDMUTEX.0) as u32,
            }
        };
        let mut texture = None;
        let device = if staging {
            &self.device
        } else {
            self.allocation_device()
        };
        unsafe { device.CreateTexture2D(&desc, None, Some(&mut texture))? };
        texture.ok_or_else(|| PreviewError::D3d("CreateTexture2D returned null".to_owned()))
    }
}

pub struct GpuTexture {
    context: Arc<GpuContext>,
    allocation: ID3D11Texture2D,
    texture: ID3D11Texture2D,
    mutex: IDXGIKeyedMutex,
    shared_handle: Option<OwnedHandle>,
    width: u32,
    height: u32,
}

impl GpuTexture {
    pub fn new(context: Arc<GpuContext>, width: u32, height: u32) -> Result<Self, PreviewError> {
        let allocation = context.create_texture(width, height, false)?;
        let resource: IDXGIResource1 = allocation.cast()?;
        let access = DXGI_SHARED_RESOURCE_READ.0 | DXGI_SHARED_RESOURCE_WRITE.0;
        let handle = unsafe { resource.CreateSharedHandle(None, access, None)? };
        let shared_handle = Some(unsafe { OwnedHandle::from_raw_handle(handle.0 as RawHandle) });
        let texture = if context.allocation_device() == context.device() {
            allocation.clone()
        } else {
            open_shared_texture(context.device(), handle)?
        };
        let mutex: IDXGIKeyedMutex = texture.cast()?;
        Ok(Self {
            context,
            allocation,
            texture,
            mutex,
            shared_handle,
            width,
            height,
        })
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn raw(&self) -> *mut c_void {
        self.texture.as_raw()
    }

    pub fn texture(&self) -> &ID3D11Texture2D {
        &self.texture
    }

    pub fn shared_handle(&self) -> Option<HANDLE> {
        self.shared_handle
            .as_ref()
            .map(|handle| HANDLE(handle.as_raw_handle()))
    }

    pub fn context(&self) -> &Arc<GpuContext> {
        &self.context
    }

    fn acquire_key(&self, key: u64) -> Result<(), PreviewError> {
        unsafe { self.mutex.AcquireSync(key, ACQUIRE_TIMEOUT_MS) }.map_err(|error| {
            PreviewError::D3d(format!(
                "keyed mutex acquire({key}) failed within {ACQUIRE_TIMEOUT_MS} ms: {error}"
            ))
        })
    }

    pub fn acquire_producer(&self) -> Result<(), PreviewError> {
        self.acquire_key(PRODUCER_KEY)
    }

    pub fn release_producer(&self) -> Result<(), PreviewError> {
        unsafe { self.mutex.ReleaseSync(FRAME_READY_KEY)? };
        Ok(())
    }

    pub fn acquire_consumer(&self) -> Result<(), PreviewError> {
        self.acquire_key(FRAME_READY_KEY)
    }

    /// Frame textures are single-writer: the producer renders once and hands
    /// the texture over with key `1`; consumers acquire `1` and release back
    /// to `1`, so the immutable cached frame can be re-read or re-imported on
    /// cache hits and redraws without invalidating the keyed mutex.
    pub fn release_consumer(&self) -> Result<(), PreviewError> {
        unsafe { self.mutex.ReleaseSync(FRAME_READY_KEY)? };
        Ok(())
    }

    pub fn readback_rgba(&self) -> Result<Vec<u8>, PreviewError> {
        let staging = self.context.create_texture(self.width, self.height, true)?;
        let row_bytes = self.width as usize * 4;
        let mut out = vec![0u8; row_bytes * self.height as usize];
        self.acquire_consumer()?;
        let result = (|| -> Result<(), PreviewError> {
            unsafe {
                self.context
                    .immediate()
                    .CopyResource(&staging, &self.texture);
                let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
                self.context
                    .immediate()
                    .Map(&staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))?;
                let src = mapped.pData.cast::<u8>();
                for row in 0..self.height as usize {
                    let src_row = src.add(row * mapped.RowPitch as usize);
                    let dst = &mut out[row * row_bytes..(row + 1) * row_bytes];
                    dst.copy_from_slice(std::slice::from_raw_parts(src_row, row_bytes));
                }
                self.context.immediate().Unmap(&staging, 0);
            }
            Ok(())
        })();
        let _ = self.release_consumer();
        result?;
        Ok(out)
    }

    /// Gets a device-local view of the shared texture without retaining the
    /// source. Prefer `import_into_arc` or `PreviewFrame::import_texture` so
    /// the producer-side texture/device cannot be released while the import
    /// is still in use.
    pub fn import_into(&self, device: &ID3D11Device) -> Result<ImportedTexture, PreviewError> {
        self.import_with_owner(device, None)
    }

    /// Gets a device-local view while retaining the allocation and shared handle,
    /// even if the worker or cache releases its reference to the frame.
    pub fn import_into_arc(
        self: &Arc<Self>,
        device: &ID3D11Device,
    ) -> Result<ImportedTexture, PreviewError> {
        self.import_with_owner(
            device,
            Some(Arc::clone(self) as Arc<dyn std::any::Any + Send + Sync>),
        )
    }

    pub(crate) fn import_with_owner(
        &self,
        device: &ID3D11Device,
        owner: Option<Arc<dyn std::any::Any + Send + Sync>>,
    ) -> Result<ImportedTexture, PreviewError> {
        let texture = if device == self.context.allocation_device() {
            self.allocation.clone()
        } else {
            let handle = self
                .shared_handle()
                .ok_or_else(|| PreviewError::D3d("texture has no shared handle".to_owned()))?;
            open_shared_texture(device, handle)?
        };
        let mutex: IDXGIKeyedMutex = texture.cast()?;
        let mut view = None;
        unsafe {
            device.CreateShaderResourceView(&texture, None, Some(&mut view))?;
        }
        let view = view.ok_or_else(|| {
            PreviewError::D3d("CreateShaderResourceView returned null".to_owned())
        })?;
        Ok(ImportedTexture {
            _owner: owner,
            texture,
            view,
            mutex,
            width: self.width,
            height: self.height,
        })
    }
}

fn open_shared_texture(
    device: &ID3D11Device,
    handle: HANDLE,
) -> Result<ID3D11Texture2D, PreviewError> {
    let device: ID3D11Device1 = device.cast()?;
    Ok(unsafe { device.OpenSharedResource1(handle)? })
}

pub struct ImportedTexture {
    /// Keeps the source texture/frame, shared handle and producer device alive
    /// when created via `GpuTexture::import_into_arc` / `PreviewFrame::import_texture`.
    _owner: Option<Arc<dyn std::any::Any + Send + Sync>>,
    texture: ID3D11Texture2D,
    view: ID3D11ShaderResourceView,
    mutex: IDXGIKeyedMutex,
    width: u32,
    height: u32,
}

impl ImportedTexture {
    pub fn try_acquire_consumer(&self) -> bool {
        // WAIT_TIMEOUT is a positive HRESULT and must not be treated as success.
        unsafe {
            (Interface::vtable(&self.mutex).AcquireSync)(self.mutex.as_raw(), FRAME_READY_KEY, 0).0
                == 0
        }
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn texture(&self) -> &ID3D11Texture2D {
        &self.texture
    }

    pub fn view(&self) -> &ID3D11ShaderResourceView {
        &self.view
    }

    pub fn acquire_consumer(&self) -> Result<(), PreviewError> {
        unsafe { self.mutex.AcquireSync(FRAME_READY_KEY, ACQUIRE_TIMEOUT_MS) }
            .map_err(|error| {
                PreviewError::D3d(format!(
                    "imported keyed mutex acquire({FRAME_READY_KEY}) failed within {ACQUIRE_TIMEOUT_MS} ms: {error}"
                ))
            })?;
        Ok(())
    }

    /// Mirrors `GpuTexture::release_consumer`: cached frames are immutable
    /// single-writer resources, so the frame-ready key stays `1` for the next
    /// consumer/redraw while the owning `ImportedTexture` keeps the source
    /// frame and shared handle alive.
    pub fn release_consumer(&self) -> Result<(), PreviewError> {
        unsafe { self.mutex.ReleaseSync(FRAME_READY_KEY)? };
        Ok(())
    }

    pub fn validate_access(&self) -> Result<(), PreviewError> {
        self.acquire_consumer()?;
        self.release_consumer()
    }
}
