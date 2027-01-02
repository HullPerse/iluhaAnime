use std::fmt;

#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", serde(rename_all = "lowercase"))]
pub enum MediaFileKind {
    Tv,
    Movie,
    Special,
}

#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", serde(rename_all = "lowercase"))]
pub enum MediaSidecarKind {
    Audio,
    Subs,
}

#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", serde(rename_all = "lowercase"))]
pub enum MediaTokenEnclosed {
    Bracket,
    Paren,
    Plain,
}

#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", serde(rename_all = "camelCase"))]
pub enum MediaTokenKind {
    Group,
    Studio,
    Service,
    Source,
    Lang,
    Codec,
    Resolution,
    Depth,
    Audio,
    Subs,
    Dub,
    Season,
    Part,
    Episode,
    SeasonEpisode,
    Year,
    Crc,
    Special,
    Type,
    Tag,
    Title,
    Unknown,
}

#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MediaSidecar {
    pub kind: MediaSidecarKind,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub studio: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub origin: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub variant: Option<String>,
    pub lang: Vec<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "is_false"))]
    pub dub: bool,
}

#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[derive(Debug, Clone, Default, PartialEq, Eq)]
#[cfg_attr(feature = "serde", serde(rename_all = "camelCase"))]
pub struct MediaEpisode {
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub number: Option<u32>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub number_alt: Option<u32>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub title: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub of_total: Option<u32>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub version: Option<u32>,
}

#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[derive(Debug, Clone, PartialEq)]
#[cfg_attr(feature = "serde", serde(rename_all = "camelCase"))]
pub struct MediaFileParse {
    pub title: String,
    pub search_title: String,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub season: Option<u32>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub part: Option<u32>,
    pub episode: MediaEpisode,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub year: Option<u32>,
    pub kind: MediaFileKind,
    pub groups: Vec<String>,
    pub lang: Vec<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub audio: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub audio_lang: Option<Vec<String>>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub subs: Option<Vec<String>>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub source: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub service: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub codec: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub resolution: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub depth: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub crc: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub sequel: Option<u32>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub arc: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub variant: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub special: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub sidecar: Option<MediaSidecar>,
    pub tags: Vec<String>,
    #[cfg_attr(feature = "serde", serde(serialize_with = "serialize_confidence"))]
    pub confidence: f64,
    #[cfg_attr(
        feature = "serde",
        serde(rename = "type", skip_serializing_if = "Option::is_none")
    )]
    pub type_: Option<String>,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "is_false"))]
    pub dub: bool,
    #[cfg_attr(feature = "serde", serde(skip_serializing_if = "Option::is_none"))]
    pub sub_variant: Option<String>,
}

#[cfg(feature = "serde")]
fn is_false(value: &bool) -> bool {
    !*value
}

#[cfg(feature = "serde")]
fn serialize_confidence<S>(value: &f64, serializer: S) -> Result<S::Ok, S::Error>
where
    S: serde::Serializer,
{
    if value.fract() == 0.0 && *value >= 0.0 && *value <= u64::MAX as f64 {
        serializer.serialize_u64(*value as u64)
    } else {
        serializer.serialize_f64(*value)
    }
}

impl fmt::Display for MediaFileKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Tv => "tv",
            Self::Movie => "movie",
            Self::Special => "special",
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ClassifiedToken {
    pub value: String,
    pub enclosed: MediaTokenEnclosed,
    pub kind: MediaTokenKind,
    pub bracket_group: Option<u32>,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct FieldBag {
    pub groups: Vec<String>,
    pub langs: Vec<String>,
    pub type_: Option<String>,
    pub dub: bool,
    pub special: Option<String>,
    pub source: Option<String>,
    pub service: Option<String>,
    pub codec: Option<String>,
    pub resolution: Option<String>,
    pub depth: Option<String>,
    pub audio: Option<String>,
    pub subs: Vec<String>,
    pub sub_variant: Option<String>,
    pub crc: Option<String>,
    pub year: Option<u32>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DirContext {
    pub title_words: Vec<String>,
    pub season: Option<u32>,
    pub of_total: Option<u32>,
    pub subs: Vec<String>,
    pub sub_variant: Option<String>,
    pub year: Option<u32>,
    pub source: Option<String>,
    pub service: Option<String>,
    pub codec: Option<String>,
    pub resolution: Option<String>,
    pub groups: Vec<String>,
    pub langs: Vec<String>,
    pub has_movie_root: bool,
    pub has_special: bool,
}
