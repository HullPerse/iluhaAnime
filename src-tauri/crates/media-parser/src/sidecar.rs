use crate::classify::classify_media_tokens;
use crate::tokenize::tokenize_media_name;
use crate::tokens::{canonical_lang, canonical_service, TRACK_STUDIOS};
use crate::types::{MediaSidecar, MediaSidecarKind, MediaTokenKind};

pub(crate) fn split_sidecar_stem(stem: &str) -> (&str, Option<&str>) {
    let bytes = stem.as_bytes();
    if bytes.len() < 3 {
        return (stem, None);
    }
    for index in (0..bytes.len() - 1).rev() {
        if matches!(bytes[index], b')' | b']')
            && bytes[index + 1] == b'.'
            && index + 2 < bytes.len()
        {
            return (&stem[..=index], Some(&stem[index + 2..]));
        }
    }
    (stem, None)
}

fn is_studio(value: &str) -> bool {
    TRACK_STUDIOS
        .iter()
        .any(|studio| value.eq_ignore_ascii_case(studio))
}

pub(crate) fn parse_sidecar_suffix(
    suffix: Option<&str>,
    kind: MediaSidecarKind,
    dir_langs: &[String],
) -> MediaSidecar {
    let mut sidecar = MediaSidecar {
        kind,
        studio: None,
        origin: None,
        variant: None,
        lang: Vec::new(),
        dub: false,
    };
    if let Some(suffix) = suffix {
        if is_studio(suffix) {
            sidecar.studio = Some(suffix.to_string());
            sidecar.lang = dir_langs.to_vec();
            return sidecar;
        }
        for token in classify_media_tokens(tokenize_media_name(suffix)) {
            match token.kind {
                MediaTokenKind::Studio => {
                    sidecar.studio = Some(token.value);
                }
                MediaTokenKind::Service => {
                    sidecar.origin = Some(
                        canonical_service(&token.value)
                            .map(str::to_string)
                            .unwrap_or(token.value),
                    );
                }
                MediaTokenKind::Dub => {
                    sidecar.dub = true;
                }
                MediaTokenKind::Lang => {
                    if let Some(lang) = canonical_lang(&token.value) {
                        if !sidecar.lang.iter().any(|item| item == lang) {
                            sidecar.lang.push(lang.to_string());
                        }
                    }
                }
                MediaTokenKind::Title | MediaTokenKind::Unknown => {
                    sidecar.variant = Some(match sidecar.variant {
                        Some(existing) => format!("{existing} {}", token.value),
                        None => token.value,
                    });
                }
                _ => {}
            }
        }
    }
    if sidecar.lang.is_empty() {
        sidecar.lang = dir_langs.to_vec();
    }
    sidecar
}
