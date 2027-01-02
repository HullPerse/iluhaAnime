use super::LocalRelease;
use regex_lite::Regex;
use sha2::{Digest, Sha256};
use std::ffi::OsString;
use std::fs::File;
use std::mem::size_of;
use std::os::windows::{ffi::OsStringExt, io::AsRawHandle};
use std::path::{Component, Path, Prefix};
use std::sync::LazyLock;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::Storage::FileSystem::{
    FileBasicInfo, FileIdInfo, GetFileInformationByHandleEx, GetFinalPathNameByHandleW,
    FILE_BASIC_INFO, FILE_ID_INFO, VOLUME_NAME_DOS,
};

static SEASON_EPISODE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^(.+?)[ ._\-]+s([0-9]{1,3})e([0-9]{1,4})(?:v[0-9]+)?(.*)$").unwrap()
});
static RELEASE_EPISODE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+?)\s+-\s+([0-9]{1,4})(?:[vV][0-9]+)?(.*)$").unwrap());

pub(super) fn local_release(name: &Path, timeline_key: Option<String>) -> Option<LocalRelease> {
    let episode_key = episode_key(name.file_stem()?.to_str()?)?;
    Some(LocalRelease {
        episode_key,
        timeline_key,
    })
}

fn episode_key(stem: &str) -> Option<String> {
    let mut name = stem.trim();
    while let Some(group) = name.strip_prefix('[') {
        let (_, after) = group.split_once(']')?;
        name = after.trim_start();
    }

    let (title, season, episode, tail) = if let Some(matches) = SEASON_EPISODE.captures(name) {
        let (_, [title, season, episode, tail]) = matches.extract();
        (title, Some(season.parse::<u16>().ok()?), episode, tail)
    } else {
        let (_, [title, episode, tail]) = RELEASE_EPISODE.captures(name)?.extract();
        (title, None, episode, tail)
    };
    if !release_tags(tail) {
        return None;
    }
    let title = title
        .split(|c: char| c.is_whitespace() || c == '.' || c == '_')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    if !title.chars().any(char::is_alphabetic)
        || matches!(title.as_str(), "ep" | "episode" | "серия")
    {
        return None;
    }
    let episode = episode.parse::<u16>().ok()?;
    let identity = serde_json::to_vec(&(title, season, episode)).ok()?;
    Some(format!(
        "local-episode:v1:{}",
        hex::encode(Sha256::digest(identity))
    ))
}

fn release_tags(tail: &str) -> bool {
    let mut tail = tail.trim_start();
    while let Some((tag, end)) = tail.chars().next().and_then(|c| match c {
        '[' => Some((&tail[1..], ']')),
        '(' => Some((&tail[1..], ')')),
        _ => None,
    }) {
        let Some((_, rest)) = tag.split_once(end) else {
            return false;
        };
        tail = rest.trim_start();
    }
    if tail.is_empty() {
        return true;
    }
    // Dotted release names can carry technical tags after the episode marker.
    let lower = tail
        .trim_start_matches(['.', ' ', '_'])
        .to_ascii_lowercase();
    [
        "480p", "576p", "720p", "1080p", "2160p", "web-dl", "webrip", "bluray",
    ]
    .iter()
    .any(|tag| {
        lower
            .strip_prefix(tag)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with(['.', ' ', '[', '(', '_', '-']))
    })
}

pub(super) fn stamped_file(canonical: &Path) -> Option<(FileId, String)> {
    // Do not share a timeline on network paths or when the volume cannot establish file identity.
    let file = File::open(canonical).ok()?;
    cut_keys(canonical, &file).map(|(id, timeline, _)| (id, timeline))
}

pub(super) fn cut_keys(canonical: &Path, file: &File) -> Option<(FileId, String, String)> {
    let Some(Component::Prefix(prefix)) = canonical.components().next() else {
        return None;
    };
    if !matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)) {
        return None;
    }
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() {
        return None;
    }
    let handle = HANDLE(file.as_raw_handle());
    let (volume, id) = file_id(handle)?;
    let mut times = FILE_BASIC_INFO::default();
    // Both output buffers match their Win32 information classes and live through the calls.
    unsafe {
        GetFileInformationByHandleEx(
            handle,
            FileBasicInfo,
            std::ptr::from_mut(&mut times).cast(),
            size_of::<FILE_BASIC_INFO>() as u32,
        )
        .ok()?;
    }
    if times.ChangeTime == 0 || times.LastWriteTime == 0 {
        return None;
    }
    let bytes = serde_json::to_vec(&(
        volume,
        id,
        metadata.len(),
        times.CreationTime,
        times.LastWriteTime,
        times.ChangeTime,
    ))
    .ok()?;
    let rename_stamp = serde_json::to_vec(&(
        volume,
        id,
        metadata.len(),
        times.CreationTime,
        times.LastWriteTime,
    ))
    .ok()?;
    Some((
        (volume, id),
        format!("local-file:v1:{}", hex::encode(Sha256::digest(bytes))),
        hex::encode(Sha256::digest(rename_stamp)),
    ))
}

pub(super) fn open_path(file: &File) -> Option<std::path::PathBuf> {
    let handle = HANDLE(file.as_raw_handle());
    let mut buffer = vec![0u16; 512];
    // The buffer is writable for the duration of the Win32 call.
    let mut length =
        unsafe { GetFinalPathNameByHandleW(handle, &mut buffer, VOLUME_NAME_DOS) } as usize;
    if length >= buffer.len() && length <= 32_768 {
        buffer.resize(length + 1, 0);
        length =
            unsafe { GetFinalPathNameByHandleW(handle, &mut buffer, VOLUME_NAME_DOS) } as usize;
    }
    (length != 0 && length < buffer.len()).then(|| OsString::from_wide(&buffer[..length]).into())
}

pub(super) type FileId = (u64, [u8; 16]);

pub(super) fn queue_file_id(path: &Path) -> Option<FileId> {
    let file = File::open(path).ok()?;
    file_id(HANDLE(file.as_raw_handle()))
}

pub(super) fn directory_id(path: &Path) -> Option<FileId> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows::Win32::Storage::FileSystem::FILE_FLAG_BACKUP_SEMANTICS;
    let file = std::fs::OpenOptions::new()
        .read(true)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0)
        .open(path)
        .ok()?;
    file_id(HANDLE(file.as_raw_handle()))
}

fn file_id(handle: HANDLE) -> Option<FileId> {
    let mut identity = FILE_ID_INFO::default();
    // The output buffer matches the FileIdInfo information class.
    unsafe {
        GetFileInformationByHandleEx(
            handle,
            FileIdInfo,
            std::ptr::from_mut(&mut identity).cast(),
            size_of::<FILE_ID_INFO>() as u32,
        )
        .ok()?;
    }
    let id = identity.FileId.Identifier;
    (id != [0; 16]).then_some((identity.VolumeSerialNumber, id))
}
