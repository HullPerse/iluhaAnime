use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};
use serde::Serialize;

#[derive(Serialize)]
pub(crate) struct FileFailure {
    pub path: String,
    pub error: String,
}

pub(crate) fn is_extra_file(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.contains("_upscaled") || name.contains("_converted"))
}

pub(crate) fn file_in_root(root: &Path, path: &Path) -> Result<PathBuf> {
    if !fs::symlink_metadata(path)?.file_type().is_file() {
        bail!("not a regular file");
    }
    let path = path.canonicalize()?;
    if !path.starts_with(root) || path == root {
        bail!("file is outside its folder");
    }
    Ok(path)
}

pub(crate) fn recycle_files(paths: Vec<PathBuf>) -> Vec<FileFailure> {
    paths
        .into_iter()
        .filter_map(|path| {
            recycle(&path).err().map(|error| FileFailure {
                path: path.to_string_lossy().into_owned(),
                error: format!("{error:#}"),
            })
        })
        .collect()
}

#[cfg(windows)]
fn recycle(path: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{
        BHID_Transfer, FOLDERID_RecycleBinFolder, IShellItem, ITransferSource,
        SHCreateItemFromParsingName, SHGetKnownFolderItem, KF_FLAG_DEFAULT,
    };

    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            // SAFETY: this guard is created after successful CoInitializeEx on this thread.
            unsafe { CoUninitialize() };
        }
    }

    // SAFETY: arguments are valid for these Shell calls, and all COM objects are
    // released on this blocking worker before the apartment is uninitialized.
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let _apartment = Apartment;
        let mut wide: Vec<_> = path.as_os_str().encode_wide().collect();
        if wide.starts_with(&[92, 92, 63, 92]) && wide.get(5) == Some(&58) {
            wide.drain(..4);
        }
        wide.push(0);
        let item: IShellItem = SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None)?;
        let bin: IShellItem =
            SHGetKnownFolderItem(&FOLDERID_RecycleBinFolder, KF_FLAG_DEFAULT, None)?;
        let source: ITransferSource = item.GetParent()?.BindToHandler(None, &BHID_Transfer)?;
        source.RecycleItem(&item, &bin, 0).context("recycle file")?;
    }
    if path.try_exists()? {
        bail!("the file was not moved to the Recycle Bin");
    }
    Ok(())
}

#[cfg(not(windows))]
fn recycle(_path: &Path) -> Result<()> {
    bail!("the Windows Recycle Bin is unavailable")
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "moves a disposable fixture to the Windows Recycle Bin"]
    fn recycles_a_real_windows_fixture() {
        let path =
            std::env::temp_dir().join(format!("iluha-recycle-test-{}.txt", std::process::id()));
        let mut file = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&path)
            .unwrap();
        std::io::Write::write_all(&mut file, b"iluhaAnime Recycle Bin test").unwrap();
        drop(file);

        let failures = recycle_files(vec![path.canonicalize().unwrap()]);
        assert!(
            failures.is_empty(),
            "{}",
            failures.first().map_or("", |failure| &failure.error)
        );
        assert!(!path.exists());
    }
}
