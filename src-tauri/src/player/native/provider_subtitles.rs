use crate::stream::anime_lib_models::SubtitleTrack;
use iluha_native_player::ProviderSubtitle;
use iluha_player_ui::SubtitleOption;
use reqwest::{header, redirect, Client, Url};
use std::collections::{BTreeMap, BTreeSet};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::Manager;
use tempfile::NamedTempFile;

const MAX_BYTES: usize = 2 * 1024 * 1024;
const MAX_TRACKS: usize = 32;
const MAX_FILES: usize = 64;
static DOWNLOADS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(4);
type CacheKey = (String, String, BTreeMap<String, String>);

pub(super) struct SubtitleCache {
    app: tauri::AppHandle,
    files: Mutex<BTreeMap<CacheKey, NamedTempFile>>,
}

impl SubtitleCache {
    pub(super) fn new(app: tauri::AppHandle) -> Self {
        Self {
            app,
            files: Mutex::default(),
        }
    }

    pub(super) fn options(
        self: &Arc<Self>,
        tracks: &[SubtitleTrack],
        proxy: &str,
    ) -> Vec<SubtitleOption> {
        let client = Arc::new(OnceLock::new());
        let mut ids = BTreeSet::new();
        tracks
            .iter()
            .take(MAX_TRACKS)
            .filter_map(|track| {
                if track.id.is_empty()
                    || track.id.len() > 256
                    || !ids.insert(track.id.clone())
                    || track.url.len() > 8192
                    || track.headers.len() > 32
                    || track
                        .headers
                        .iter()
                        .map(|(name, value)| name.len() + value.len())
                        .sum::<usize>()
                        > 16 * 1024
                {
                    return None;
                }
                let url = Url::parse(&track.url).ok()?;
                if !matches!(url.scheme(), "http" | "https")
                    || !url.has_host()
                    || !url.username().is_empty()
                    || url.password().is_some()
                {
                    return None;
                }
                let language: String = track
                    .language
                    .trim()
                    .chars()
                    .filter(|ch| !ch.is_control())
                    .take(96)
                    .collect();
                let label = if language.is_empty() {
                    "Субтитры провайдера".into()
                } else {
                    language.clone()
                };
                let cache = self.clone();
                let client = client.clone();
                let key = (
                    url.as_str().to_owned(),
                    proxy.to_owned(),
                    track.headers.clone(),
                );
                let id = track.id.clone();
                Some(SubtitleOption {
                    id: id.clone(),
                    label: label.clone(),
                    is_default: track.is_default,
                    load: Arc::new(move || {
                        let path = cache.load(&key, &url, &client)?;
                        Ok(Arc::new(ProviderSubtitle {
                            id: id.clone(),
                            path: path.to_str().ok_or("Недопустимый путь к субтитрам")?.into(),
                            label: label.clone(),
                            language: language.clone(),
                        }))
                    }),
                })
            })
            .collect()
    }

    fn load(
        &self,
        key: &CacheKey,
        url: &Url,
        client: &OnceLock<Result<Client, String>>,
    ) -> Result<PathBuf, String> {
        let lock = || {
            self.files
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner)
        };
        {
            let files = lock();
            if let Some(file) = files.get(key) {
                return Ok(file.path().to_owned());
            }
            if files.len() >= MAX_FILES {
                return Err("Достигнут лимит файлов субтитров".into());
            }
        }
        let client = client
            .get_or_init(|| subtitle_client(&key.1))
            .as_ref()
            .map_err(Clone::clone)?;
        let body = tauri::async_runtime::block_on(async {
            tokio::time::timeout(Duration::from_secs(10), download(client, url, &key.2)).await
        })
        .map_err(|_| "Истекло время ожидания субтитров")??;
        let suffix =
            subtitle_suffix(&body).ok_or("Провайдер вернул неподдерживаемый формат субтитров")?;
        let mut files = lock();
        if let Some(file) = files.get(key) {
            return Ok(file.path().to_owned());
        }
        if files.len() >= MAX_FILES {
            return Err("Достигнут лимит файлов субтитров".into());
        }
        let dir = self
            .app
            .path()
            .app_cache_dir()
            .map_err(|error| error.to_string())?;
        std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
        let mut file = tempfile::Builder::new()
            .prefix("native-subtitle-")
            .suffix(suffix)
            .tempfile_in(dir)
            .map_err(|error| error.to_string())?;
        file.write_all(&body).map_err(|error| error.to_string())?;
        let path = file.path().to_owned();
        files.insert(key.clone(), file);
        Ok(path)
    }
}

fn subtitle_client(proxy: &str) -> Result<Client, String> {
    let mut builder = Client::builder()
        .connect_timeout(Duration::from_secs(4))
        .redirect(redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5
                || attempt
                    .previous()
                    .first()
                    .is_none_or(|first| first.origin() != attempt.url().origin())
            {
                attempt.stop()
            } else {
                attempt.follow()
            }
        }));
    builder = if proxy.is_empty() {
        builder.no_proxy()
    } else {
        builder.proxy(reqwest::Proxy::all(proxy).map_err(|_| "Некорректный прокси для субтитров")?)
    };
    builder
        .build()
        .map_err(|_| "Не удалось подготовить загрузку субтитров".into())
}

async fn download(
    client: &Client,
    url: &Url,
    fields: &BTreeMap<String, String>,
) -> Result<Vec<u8>, String> {
    let _permit = DOWNLOADS
        .acquire()
        .await
        .map_err(|_| "Загрузка субтитров недоступна")?;
    let mut headers = header::HeaderMap::new();
    for (name, value) in fields {
        let Ok(name) = header::HeaderName::try_from(name.as_str()) else {
            continue;
        };
        let Ok(value) = header::HeaderValue::try_from(value.as_str()) else {
            continue;
        };
        if !matches!(
            name.as_str(),
            "host" | "content-length" | "transfer-encoding" | "proxy-authorization" | "connection"
        ) {
            headers.insert(name, value);
        }
    }
    let mut response = client
        .get(url.clone())
        .headers(headers)
        .send()
        .await
        .map_err(|_| "Не удалось загрузить субтитры провайдера")?;
    if !response.status().is_success() {
        return Err(format!(
            "Субтитры недоступны (HTTP {})",
            response.status().as_u16()
        ));
    }
    if response
        .content_length()
        .is_some_and(|size| size > MAX_BYTES as u64)
    {
        return Err("Файл субтитров слишком большой".into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Не удалось прочитать субтитры")?
    {
        if body.len() + chunk.len() > MAX_BYTES {
            return Err("Файл субтитров слишком большой".into());
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

fn subtitle_suffix(bytes: &[u8]) -> Option<&'static str> {
    let header = String::from_utf8_lossy(&bytes[..bytes.len().min(4096)]);
    let header = header.trim_start_matches('﻿').trim_start();
    if header.starts_with("WEBVTT") {
        return Some(".vtt");
    }
    if header
        .lines()
        .take(24)
        .any(|line| matches!(line.trim(), "[Script Info]" | "[Events]"))
    {
        return Some(".ass");
    }
    header
        .lines()
        .take(6)
        .any(|line| {
            line.as_bytes().first().is_some_and(u8::is_ascii_digit)
                && line.contains(" --> ")
                && line.contains(':')
        })
        .then_some(".srt")
}
