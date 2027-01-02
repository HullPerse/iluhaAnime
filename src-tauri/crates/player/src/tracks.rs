use crate::state::{TrackIdentity, TrackPreference, TrackRoles, TrackSelection};
use serde::Deserialize;
use std::sync::Arc;

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Kind {
    Audio,
    Sub,
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
struct RawTrack {
    id: i64,
    #[serde(rename = "type")]
    kind: Kind,
    #[serde(default)]
    lang: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    forced: bool,
    #[serde(default, rename = "hearing-impaired")]
    hearing_impaired: bool,
    #[serde(default, rename = "visual-impaired")]
    visual_impaired: bool,
    #[serde(default)]
    commentary: bool,
    #[serde(default)]
    original: bool,
    #[serde(default)]
    codec: String,
    #[serde(default, rename = "demux-channels")]
    channels: Option<serde_json::Value>,
    #[serde(default, rename = "external-filename")]
    external_filename: Option<String>,
}

struct Track {
    id: i64,
    kind: Kind,
    identity: Option<Arc<TrackIdentity>>,
    legacy_key: String,
}

#[derive(Default)]
pub(crate) struct Catalog(Vec<Track>);

impl Catalog {
    pub fn parse(json: &str) -> serde_json::Result<Self> {
        let tracks: Vec<RawTrack> = serde_json::from_str(json)?;
        Ok(Self(
            tracks
                .into_iter()
                .filter(|track| track.kind != Kind::Other)
                .map(|track| {
                    let language = normalize_language(&track.lang);
                    let title = normalize_label(&track.title);
                    let legacy_key = track.legacy_key();
                    let identity = (!language.is_empty() || !title.is_empty()).then(|| {
                        Arc::new(TrackIdentity {
                            language,
                            title,
                            roles: TrackRoles {
                                forced: track.forced,
                                hearing_impaired: track.hearing_impaired,
                                visual_impaired: track.visual_impaired,
                                commentary: track.commentary,
                                original: track.original,
                            },
                        })
                    });
                    Track {
                        id: track.id,
                        kind: track.kind,
                        identity,
                        legacy_key,
                    }
                })
                .collect(),
        ))
    }

    pub fn identity(
        &self,
        kind: Kind,
        selection: Option<TrackSelection>,
    ) -> Option<Arc<TrackIdentity>> {
        let Some(TrackSelection::Id(id)) = selection else {
            return None;
        };
        self.0
            .iter()
            .find(|track| track.kind == kind && track.id == id)
            .and_then(|track| track.identity.clone())
    }

    pub fn resolve(&self, kind: Kind, preference: &TrackPreference) -> Option<String> {
        match preference {
            TrackPreference::Off => Some("no".into()),
            TrackPreference::Automatic => Some("auto".into()),
            TrackPreference::Match(identity) => {
                let mut matches = self.0.iter().filter(|track| {
                    track.kind == kind && track.identity.as_deref() == Some(identity)
                });
                let id = matches.next()?.id;
                matches.next().is_none().then(|| id.to_string())
            }
            TrackPreference::LegacyKey(key) if !key.is_empty() => {
                let mut matches = self
                    .0
                    .iter()
                    .filter(|track| track.kind == kind && &track.legacy_key == key);
                let id = matches.next()?.id;
                matches.next().is_none().then(|| id.to_string())
            }
            TrackPreference::LegacyKey(_) => None,
        }
    }
}

fn normalize_label(text: &str) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

impl RawTrack {
    fn legacy_key(&self) -> String {
        let kind = if self.kind == Kind::Audio {
            "audio"
        } else {
            "sub"
        };
        let normalize = |text: &str| normalize_label(text).replace('\\', "/");
        if let Some(path) = self
            .external_filename
            .as_deref()
            .filter(|path| !path.is_empty())
        {
            return format!("external:{kind}:{}", normalize(path));
        }
        let values = [
            normalize(&self.lang),
            normalize(&self.title),
            normalize(&self.codec),
            normalize(
                self.channels
                    .as_ref()
                    .and_then(serde_json::Value::as_str)
                    .unwrap_or_default(),
            ),
            if self.forced {
                "forced".into()
            } else {
                String::new()
            },
        ];
        let joined = values
            .into_iter()
            .filter(|value| !value.is_empty())
            .collect::<Vec<_>>()
            .join("|");
        if joined.is_empty() {
            String::new()
        } else {
            format!("{kind}:{joined}")
        }
    }
}

pub fn normalize_language(language: &str) -> String {
    let language = language.trim().to_ascii_lowercase().replace('_', "-");
    let (primary, region) = language.split_once('-').unwrap_or((&language, ""));
    let primary = match primary {
        "und" => "",
        "ja" => "jpn",
        "ru" => "rus",
        "en" => "eng",
        "uk" => "ukr",
        "zh" | "chi" => "zho",
        "ko" => "kor",
        primary => primary,
    };
    if region.is_empty() || primary.is_empty() {
        primary.to_owned()
    } else {
        format!("{primary}-{region}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_only_a_unique_language_title_and_role() {
        let source = Catalog::parse(
            r#"[{"id":1,"type":"sub","title":"  Signs ","lang":"JA","forced":true}]"#,
        )
        .unwrap();
        let preference = TrackPreference::Match(
            source
                .identity(Kind::Sub, Some(TrackSelection::Id(1)))
                .unwrap()
                .as_ref()
                .clone(),
        );
        let tracks = r#"
            {"id":1,"type":"sub","title":"signs","lang":"jpn"},
            {"id":2,"type":"sub","title":"signs","lang":"eng","forced":true},
            {"id":3,"type":"sub","title":"dialogue","lang":"jpn","forced":true},
            {"id":4,"type":"sub","title":"signs","lang":"jpn","forced":true},
            {"id":4,"type":"audio","title":"signs","lang":"jpn","forced":true}
        "#;
        let reordered = Catalog::parse(&format!("[{tracks}]")).unwrap();
        assert_eq!(
            reordered.resolve(Kind::Sub, &preference).as_deref(),
            Some("4")
        );
        let duplicate = r#"{"id":5,"type":"sub","title":"signs","lang":"jpn","forced":true}"#;
        let ambiguous = Catalog::parse(&format!("[{tracks},{duplicate}]")).unwrap();
        assert_eq!(ambiguous.resolve(Kind::Sub, &preference), None);
        assert_eq!(
            ambiguous
                .resolve(Kind::Sub, &TrackPreference::Off)
                .as_deref(),
            Some("no")
        );
    }
}
