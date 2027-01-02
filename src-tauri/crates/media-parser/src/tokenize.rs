use crate::text::{is_js_space, js_trim, normalize_dashes};
use crate::tokens::KNOWN_EXTS;
use crate::types::MediaTokenEnclosed;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NameToken {
    pub value: String,
    pub enclosed: MediaTokenEnclosed,
}

pub fn strip_media_extension(filename: &str) -> (&str, Option<&str>) {
    let Some(dot) = filename.rfind('.') else {
        return (filename, None);
    };
    if dot == 0 {
        return (filename, None);
    }
    let ext = &filename[dot + 1..];
    if KNOWN_EXTS
        .iter()
        .any(|known| ext.eq_ignore_ascii_case(known))
    {
        (&filename[..dot], Some(ext))
    } else {
        (filename, None)
    }
}

pub fn tokenize_media_name(stem: &str) -> Vec<NameToken> {
    let normalized = normalize_dashes(stem);
    let bytes = normalized.as_bytes();
    let mut tokens = Vec::new();
    let mut last = 0usize;
    let mut search_from = 0usize;
    while search_from < bytes.len() {
        let Some(relative) = bytes[search_from..]
            .iter()
            .position(|byte| *byte == b'[' || *byte == b'(')
        else {
            break;
        };
        let index = search_from + relative;
        let open = bytes[index];
        let close_byte = if open == b'[' { b']' } else { b')' };
        let Some(close_relative) = bytes[index + 1..]
            .iter()
            .position(|byte| *byte == close_byte)
        else {
            search_from = index + 1;
            continue;
        };
        let close = index + 1 + close_relative;
        split_plain_into(&normalized[last..index], &mut tokens);
        let inner = js_trim(&normalized[index + 1..close]);
        if !inner.is_empty() {
            tokens.push(NameToken {
                value: inner.to_string(),
                enclosed: if open == b'[' {
                    MediaTokenEnclosed::Bracket
                } else {
                    MediaTokenEnclosed::Paren
                },
            });
        }
        last = close + 1;
        search_from = last;
    }
    split_plain_into(&normalized[last..], &mut tokens);
    tokens
}

fn split_plain_into(chunk: &str, out: &mut Vec<NameToken>) {
    let bytes = chunk.as_bytes();
    let mut start = 0usize;
    let mut index = 0usize;
    while index < bytes.len() {
        let byte = bytes[index];
        if byte == b'-' {
            let prev_digit = index > 0 && bytes[index - 1].is_ascii_digit();
            let next_digit = index + 1 < bytes.len() && bytes[index + 1].is_ascii_digit();
            if !(prev_digit && next_digit) {
                if start < index {
                    out.push(NameToken {
                        value: chunk[start..index].to_string(),
                        enclosed: MediaTokenEnclosed::Plain,
                    });
                }
                index += 1;
                start = index;
                continue;
            }
            index += 1;
        } else if matches!(byte, b' ' | b'.' | b'_') {
            if start < index {
                out.push(NameToken {
                    value: chunk[start..index].to_string(),
                    enclosed: MediaTokenEnclosed::Plain,
                });
            }
            index += 1;
            while index < bytes.len() && matches!(bytes[index], b' ' | b'.' | b'_') {
                index += 1;
            }
            start = index;
        } else {
            index += 1;
        }
    }
    if start < bytes.len() {
        out.push(NameToken {
            value: chunk[start..].to_string(),
            enclosed: MediaTokenEnclosed::Plain,
        });
    }
}

pub fn file_name_from_path(path: &str) -> &str {
    let slash = path.rfind('/');
    let backslash = path.rfind('\\');
    let cut = match (slash, backslash) {
        (Some(a), Some(b)) => Some(a.max(b)),
        (Some(a), None) | (None, Some(a)) => Some(a),
        (None, None) => None,
    };
    let Some(cut) = cut else {
        return path;
    };
    let name = &path[cut + 1..];
    if name.is_empty() {
        path
    } else {
        name
    }
}

pub fn media_file_extension(name: &str) -> String {
    match name.rfind('.') {
        Some(dot) => name[dot + 1..].to_lowercase(),
        None => String::new(),
    }
}

pub fn is_track_file_name(name: &str, track_exts: &std::collections::HashSet<String>) -> bool {
    let ext = media_file_extension(name);
    !ext.is_empty() && track_exts.contains(&ext)
}

pub fn is_video_file_name(name: &str, extensions: &[String]) -> bool {
    let base = file_name_from_path(name).to_lowercase();
    extensions
        .iter()
        .any(|extension| base.ends_with(&format!(".{}", extension.to_lowercase())))
}

pub fn is_js_space_only(value: &str) -> bool {
    value.chars().all(is_js_space)
}
