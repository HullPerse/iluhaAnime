//! Per-title stream preferences.
//!
//! A voice-over, a quality and the chosen audio/subtitle language are title
//! choices: they should survive the next episode and the next launch. The
//! resume position is per episode and stays in `player::watch`, so it is not
//! part of this record.
//!
//! Stored in the existing app cache under the `stream` namespace rather than a
//! dedicated table: it is the same mechanism the watch position uses, has no
//! schema migration and is written on every switch.

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use crate::app_db;

const PREFS_NAMESPACE: &str = "stream";
const PREFS_KEY_PREFIX: &str = "prefs:";
const MAX_FIELD_LEN: usize = 256;
static PREFS_WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Which of the two remembered streams the title opens with. A voice-over and
/// a subtitle release are different rows, so the title keeps one of each and
/// this field decides the active one.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum StreamActiveKind {
    #[default]
    Voice,
    Sub,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StreamPrefs {
    pub source_id: String,
    pub media_id: String,
    /// `<player>:<teamId>` of the remembered voice-over, for example
    /// `Kodik:32412`. Episode independent.
    #[serde(default)]
    pub variant_id: String,
    /// `<player>:<teamId>` of the remembered subtitle release, when the title
    /// has one. Kept apart from the voice-over so picking subtitles does not
    /// erase the voice-over choice.
    #[serde(default)]
    pub sub_variant_id: String,
    /// The stream the title was last opened with.
    #[serde(default)]
    pub active_kind: StreamActiveKind,
    /// Quality label, for example `720p`. Empty means "best available".
    #[serde(default)]
    pub quality: String,
    /// Language code (or track title) of the chosen audio track.
    #[serde(default)]
    pub audio_lang: String,
    /// Language code (or track title) of the chosen subtitle track.
    #[serde(default)]
    pub sub_lang: String,
    /// Whether subtitles are shown at all.
    #[serde(default = "subs_on")]
    pub sub_enabled: bool,
    #[serde(default)]
    pub updated_at: i64,
}

const fn subs_on() -> bool {
    true
}

fn prefs_key(source_id: &str, media_id: &str) -> String {
    format!("{PREFS_KEY_PREFIX}{source_id}:{media_id}")
}

fn validate(prefs: &StreamPrefs) -> Result<(), String> {
    if prefs.source_id.trim().is_empty() || prefs.media_id.trim().is_empty() {
        return Err("stream preferences need a source and a media id".to_string());
    }
    for (name, value) in [
        ("sourceId", &prefs.source_id),
        ("mediaId", &prefs.media_id),
        ("variantId", &prefs.variant_id),
        ("subVariantId", &prefs.sub_variant_id),
        ("quality", &prefs.quality),
        ("audioLang", &prefs.audio_lang),
        ("subLang", &prefs.sub_lang),
    ] {
        if value.len() > MAX_FIELD_LEN {
            return Err(format!("stream preference {name} is too long"));
        }
    }
    Ok(())
}

pub fn load(app: &AppHandle, source_id: &str, media_id: &str) -> Option<StreamPrefs> {
    if source_id.is_empty() || media_id.is_empty() {
        return None;
    }
    let payload =
        app_db::read_cached_payload(app, PREFS_NAMESPACE, &prefs_key(source_id, media_id))
            .ok()??;
    serde_json::from_str(&payload).ok()
}

pub fn save(app: &AppHandle, mut prefs: StreamPrefs) -> Result<(), String> {
    validate(&prefs)?;
    prefs.updated_at = crate::app_db::now_seconds();
    let payload = serde_json::to_string(&prefs).map_err(|error| error.to_string())?;
    app_db::put_app_cache(
        app.clone(),
        PREFS_NAMESPACE.to_string(),
        prefs_key(&prefs.source_id, &prefs.media_id),
        payload,
        None,
    )
}

#[tauri::command]
pub async fn stream_prefs_get(
    app: AppHandle,
    source_id: String,
    media_id: String,
) -> Result<Option<StreamPrefs>, String> {
    tauri::async_runtime::spawn_blocking(move || load(&app, &source_id, &media_id))
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn stream_prefs_save(
    app: AppHandle,
    prefs: StreamPrefs,
    fields: Option<Vec<String>>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_fields(&app, prefs, fields.as_deref()))
        .await
        .map_err(|error| error.to_string())?
}

pub(crate) fn save_fields(
    app: &AppHandle,
    prefs: StreamPrefs,
    fields: Option<&[String]>,
) -> Result<(), String> {
    let _write = PREFS_WRITE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let next = if let Some(fields) = fields {
        let payload = app_db::read_cached_payload(
            app,
            PREFS_NAMESPACE,
            &prefs_key(&prefs.source_id, &prefs.media_id),
        )?;
        let payload_existed = payload.is_some();
        let base = payload
            .map(|text| {
                serde_json::from_str(&text)
                    .map_err(|error| format!("invalid stream preferences: {error}"))
            })
            .transpose()?
            .unwrap_or_else(|| prefs.clone());
        let merged = merge_fields(base.clone(), &prefs, fields)?;
        if payload_existed && merged == base {
            return Ok(());
        }
        merged
    } else {
        prefs
    };
    save(app, next)
}

fn merge_fields(
    mut base: StreamPrefs,
    patch: &StreamPrefs,
    fields: &[String],
) -> Result<StreamPrefs, String> {
    for field in fields {
        match field.as_str() {
            "variantId" => base.variant_id.clone_from(&patch.variant_id),
            "subVariantId" => base.sub_variant_id.clone_from(&patch.sub_variant_id),
            "activeKind" => base.active_kind = patch.active_kind,
            "quality" => base.quality.clone_from(&patch.quality),
            "audioLang" => base.audio_lang.clone_from(&patch.audio_lang),
            "subLang" => base.sub_lang.clone_from(&patch.sub_lang),
            "subEnabled" => base.sub_enabled = patch.sub_enabled,
            _ => return Err(format!("unknown stream preference field: {field}")),
        }
    }
    Ok(base)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_quality_patch_preserves_a_concurrent_language_selection() {
        let base = StreamPrefs {
            audio_lang: "ja".into(),
            sub_lang: "ru".into(),
            ..Default::default()
        };
        let patch = StreamPrefs {
            quality: "1080p".into(),
            ..Default::default()
        };
        let merged = merge_fields(base, &patch, &["quality".into()]).unwrap();
        assert_eq!(merged.audio_lang, "ja");
        assert_eq!(merged.sub_lang, "ru");
        assert_eq!(merged.quality, "1080p");
        assert!(merge_fields(merged, &patch, &["sourceId".into()]).is_err());
    }

    #[test]
    fn a_subtitle_patch_keeps_the_remembered_voice_over() {
        let base = StreamPrefs {
            variant_id: "Animelib:32412".into(),
            active_kind: StreamActiveKind::Voice,
            ..Default::default()
        };
        let patch = StreamPrefs {
            sub_variant_id: "Animelib:32713".into(),
            active_kind: StreamActiveKind::Sub,
            ..Default::default()
        };
        let merged =
            merge_fields(base, &patch, &["subVariantId".into(), "activeKind".into()]).unwrap();
        assert_eq!(merged.variant_id, "Animelib:32412");
        assert_eq!(merged.sub_variant_id, "Animelib:32713");
        assert_eq!(merged.active_kind, StreamActiveKind::Sub);
    }

    #[test]
    fn the_key_is_scoped_to_source_and_title() {
        assert_eq!(prefs_key("animelib", "11"), "prefs:animelib:11");
    }

    #[test]
    fn a_record_without_ids_is_rejected() {
        assert!(validate(&StreamPrefs::default()).is_err());
        assert!(validate(&StreamPrefs {
            source_id: "animelib".to_string(),
            media_id: "11".to_string(),
            ..Default::default()
        })
        .is_ok());
    }

    #[test]
    fn a_record_round_trips_through_json() {
        let prefs = StreamPrefs {
            source_id: "animelib".to_string(),
            media_id: "11".to_string(),
            variant_id: "Kodik:32412".to_string(),
            sub_variant_id: "Kodik:32713".to_string(),
            active_kind: StreamActiveKind::Sub,
            quality: "720p".to_string(),
            audio_lang: "ru".to_string(),
            sub_lang: "no".to_string(),
            sub_enabled: false,
            updated_at: 1,
        };
        let text = serde_json::to_string(&prefs).expect("serializes");
        let back: StreamPrefs = serde_json::from_str(&text).expect("deserializes");
        assert_eq!(back, prefs);
    }

    #[test]
    fn the_wire_shape_is_camel_case_with_subs_on_by_default() {
        let prefs: StreamPrefs =
            serde_json::from_str(r#"{"sourceId":"animelib","mediaId":"11"}"#).expect("parses");
        assert_eq!(prefs.source_id, "animelib");
        assert!(prefs.sub_enabled);
        assert_eq!(prefs.active_kind, StreamActiveKind::Voice);
        let json = serde_json::to_value(&prefs).expect("serializes");
        assert_eq!(json["sourceId"], "animelib");
        assert_eq!(json["mediaId"], "11");
        assert_eq!(json["activeKind"], "voice");
    }
}
