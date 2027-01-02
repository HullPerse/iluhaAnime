use std::io::Read;
use std::path::{Path, PathBuf};

const MAX_PLAYLIST_BYTES: u64 = 1024 * 1024;
const MAX_PLAYLIST_ENTRIES: usize = 2048;

pub(super) fn is_playlist(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extension.eq_ignore_ascii_case("m3u") || extension.eq_ignore_ascii_case("m3u8")
        })
}

pub(super) fn http_url(path: &Path) -> Option<reqwest::Url> {
    let value = path.to_str()?;
    if value.len() > 8192 || value.bytes().any(|byte| byte <= b' ' || byte == 127) {
        return None;
    }
    let url = reqwest::Url::parse(value).ok()?;
    (matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

pub(super) fn read(path: &Path) -> Result<Option<Vec<PathBuf>>, String> {
    if !is_playlist(path) {
        return Ok(None);
    }
    let fail = |_| "Не удалось прочитать плейлист".to_owned();
    let file = std::fs::File::open(path).map_err(fail)?;
    let mut list = String::new();
    let bytes = file
        .take(MAX_PLAYLIST_BYTES + 1)
        .read_to_string(&mut list)
        .map_err(fail)?;
    if bytes as u64 > MAX_PLAYLIST_BYTES {
        return Err("Плейлист слишком большой".into());
    }
    let lines = || list.trim_start_matches('\u{feff}').lines().map(str::trim);
    if lines().any(|line| line.starts_with("#EXT-X-")) {
        // A selected local HLS manifest is one media item, rather than a list of segments.
        return Ok(None);
    }
    let parent = path.parent().ok_or("У плейлиста нет родительской папки")?;
    let mut files = Vec::new();
    for line in lines().filter(|line| !line.is_empty() && !line.starts_with('#')) {
        if files.len() == MAX_PLAYLIST_ENTRIES {
            return Err("Слишком много элементов в плейлисте".into());
        }
        let item = Path::new(line);
        if let Some(url) = http_url(item) {
            files.push(PathBuf::from(url.as_str()));
        } else if !is_playlist(item)
            && !line.chars().any(char::is_control)
            && (item.is_absolute() || !line.contains(':'))
        {
            files.push(parent.join(item));
        }
    }
    if files.is_empty() {
        return Err("В плейлисте нет поддерживаемых файлов или ссылок".into());
    }
    Ok(Some(files))
}
