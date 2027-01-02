use crate::text::{is_js_space, js_trim, normalize_dashes};
use crate::tokens::{canonical_arc, known_arc_for_key};

fn collapse_spaces(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut in_space = false;
    for ch in value.chars() {
        if is_js_space(ch) {
            if !in_space {
                out.push(' ');
                in_space = true;
            }
        } else {
            out.push(ch);
            in_space = false;
        }
    }
    js_trim(&out).to_string()
}

pub fn norm_for_compare(text: &str) -> String {
    let lower = text.to_lowercase().replace(['.', '_'], " ");
    collapse_spaces(&lower)
}

fn split_dash_segments(normalized: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut last = 0usize;
    let mut index = 0usize;
    while index < normalized.len() {
        let ch = normalized[index..].chars().next().unwrap();
        if is_js_space(ch) {
            let ws_start = index;
            let mut cursor = index;
            while cursor < normalized.len() {
                let current = normalized[cursor..].chars().next().unwrap();
                if is_js_space(current) {
                    cursor += current.len_utf8();
                } else {
                    break;
                }
            }
            if normalized[cursor..].starts_with('-') {
                let after_dash = cursor + 1;
                if after_dash < normalized.len() {
                    let after_ch = normalized[after_dash..].chars().next().unwrap();
                    if is_js_space(after_ch) {
                        let mut end = after_dash;
                        while end < normalized.len() {
                            let current = normalized[end..].chars().next().unwrap();
                            if is_js_space(current) {
                                end += current.len_utf8();
                            } else {
                                break;
                            }
                        }
                        out.push(&normalized[last..ws_start]);
                        last = end;
                        index = end;
                        continue;
                    }
                }
            }
            index = cursor;
            continue;
        }
        index += ch.len_utf8();
    }
    out.push(&normalized[last..]);
    out
}

fn clean_head(segment: &str) -> String {
    if let Some(rest) = segment.strip_prefix('[') {
        if let Some(close) = rest.find(']') {
            let after = &rest[close + 1..];
            return js_trim(after).to_string();
        }
    }
    js_trim(segment).to_string()
}

fn strip_leading_bracket_group(value: &str) -> &str {
    if let Some(rest) = value.strip_prefix('[') {
        if let Some(close) = rest.find(']') {
            let mut cursor = close + 1;
            while cursor < rest.len() {
                let ch = rest[cursor..].chars().next().unwrap();
                if is_js_space(ch) {
                    cursor += ch.len_utf8();
                } else {
                    break;
                }
            }
            return &rest[cursor..];
        }
    }
    value
}

fn remove_trailing_group(value: &str) -> Option<&str> {
    let (open, close) = match value.as_bytes().last() {
        Some(b']') => ('[', ']'),
        Some(b')') => ('(', ')'),
        _ => return None,
    };
    let body = &value[..value.len() - 1];
    // The first closing delimiter after the opener must be the final byte.
    let start = body.rfind(close).map_or(0, |index| index + 1);
    let offset = body[start..].find(open)?;
    Some(js_trim(&body[..start + offset]))
}

fn strip_trailing_tech(segment: &str) -> &str {
    let mut result = js_trim(segment);
    while let Some(next) = remove_trailing_group(result) {
        result = next;
    }
    result
}

fn arc_key(arc: &str) -> String {
    collapse_spaces(&arc.to_lowercase().replace('-', " "))
}

fn arc_norm(segment: &str) -> Option<String> {
    let clean = strip_trailing_tech(segment);
    let words = crate::text::split_ws(clean);
    let tail = words.last().copied().unwrap_or("");
    let lower_tail = tail.to_ascii_lowercase();
    let ends_hen = lower_tail.ends_with("hen")
        && (lower_tail.len() == 3 || lower_tail.as_bytes()[lower_tail.len() - 4] == b'-');
    if !ends_hen {
        return None;
    }
    let is_hyphen_hen = lower_tail != "hen" && lower_tail.ends_with("-hen");
    if is_hyphen_hen {
        return Some(clean.to_owned());
    }
    if words.len() < 2 {
        return None;
    }
    let prev = words[words.len() - 2];
    let prefix = words[..words.len() - 2].join(" ");
    Some(js_trim(&format!("{prefix} {prev}-hen")).to_string())
}

pub struct SegmentResult {
    pub title: String,
    pub arc: Option<String>,
    pub prefix: Option<String>,
    pub movie_hint: bool,
}

fn find_segment_arc(segments: &[String], head: &str, epish: bool) -> Option<SegmentResult> {
    let middles: &[String] = if epish {
        if segments.len() >= 2 {
            &segments[1..segments.len() - 1]
        } else {
            &[]
        }
    } else {
        &segments[1..]
    };
    let hen_segment = middles.iter().find(|segment| arc_norm(segment).is_some());
    if let Some(segment) = hen_segment {
        if !head.is_empty() {
            if let Some(arc) = arc_norm(segment) {
                return Some(SegmentResult {
                    title: head.to_string(),
                    arc: Some(canonical_arc(&arc)),
                    prefix: None,
                    movie_hint: true,
                });
            }
        }
    }
    None
}

pub fn split_known_arc_tail(words: &[String]) -> Option<(Vec<String>, String)> {
    for start in 1..words.len() {
        let key = arc_key(&words[start..].join(" "));
        if key.is_empty() {
            return None;
        }
        if let Some(known) = known_arc_for_key(&key) {
            return Some((words[..start].to_vec(), known.to_string()));
        }
    }
    None
}

fn join_three_segments(segments: &[String], dir_norm: &str) -> Option<SegmentResult> {
    let first = clean_head(segments.first().map(String::as_str).unwrap_or(""));
    let second = js_trim(segments.get(1).map(String::as_str).unwrap_or("")).to_string();
    let contains = |part: &str| -> bool {
        let removed = strip_leading_bracket_group(part);
        let norm = norm_for_compare(removed);
        !norm.is_empty() && dir_norm.contains(&norm)
    };
    let first_hit = contains(&first);
    let second_hit = contains(&second);
    if first_hit && second_hit && !first.is_empty() && !second.is_empty() {
        return Some(SegmentResult {
            title: format!("{first}: {second}"),
            arc: None,
            prefix: None,
            movie_hint: true,
        });
    }
    if !first_hit && second_hit && !first.is_empty() && !second.is_empty() {
        return Some(SegmentResult {
            title: second,
            arc: None,
            prefix: Some(first),
            movie_hint: true,
        });
    }
    if first_hit && !second_hit && !first.is_empty() {
        return Some(SegmentResult {
            title: first,
            arc: None,
            prefix: None,
            movie_hint: true,
        });
    }
    None
}

fn join_two_segments(segments: &[String]) -> Option<SegmentResult> {
    let first = clean_head(segments.first().map(String::as_str).unwrap_or(""));
    let second = strip_trailing_tech(js_trim(segments.get(1).map(String::as_str).unwrap_or("")));
    if first.is_empty() || second.is_empty() {
        return None;
    }
    if let Some(arc) = arc_norm(second) {
        return Some(SegmentResult {
            title: first,
            arc: Some(canonical_arc(&arc)),
            prefix: None,
            movie_hint: true,
        });
    }
    Some(SegmentResult {
        title: format!("{first}: {second}"),
        arc: None,
        prefix: None,
        movie_hint: true,
    })
}

fn last_is_epish(last: &str) -> bool {
    let bytes = last.as_bytes();
    let Some(first) = bytes.first() else {
        return false;
    };
    if first.is_ascii_digit() {
        return true;
    }
    if *first == b's' || *first == b'S' {
        for season_digits in 1..=2usize {
            let e_index = 1 + season_digits;
            if e_index >= bytes.len() {
                break;
            }
            if !bytes[1..e_index].iter().all(|byte| byte.is_ascii_digit()) {
                break;
            }
            if (bytes[e_index] == b'e' || bytes[e_index] == b'E')
                && e_index + 1 < bytes.len()
                && bytes[e_index + 1].is_ascii_digit()
            {
                return true;
            }
        }
        return false;
    }
    (*first == b'e' || *first == b'E') && bytes.get(1).is_some_and(|byte| byte.is_ascii_digit())
}

pub(crate) fn resolve_segments(stem: &str, dir_raw: &str, fallback_title: &str) -> SegmentResult {
    let normalized = normalize_dashes(stem);
    let segments: Vec<String> = split_dash_segments(&normalized)
        .into_iter()
        .map(|segment| js_trim(segment).to_string())
        .collect();
    if segments.len() < 2 {
        return SegmentResult {
            title: fallback_title.to_string(),
            arc: None,
            prefix: None,
            movie_hint: false,
        };
    }
    let head = clean_head(segments.first().map(String::as_str).unwrap_or(""));
    let last = segments.last().map(String::as_str).unwrap_or("");
    let epish = last_is_epish(last);
    if let Some(result) = find_segment_arc(&segments, &head, epish) {
        return result;
    }
    if segments.len() == 3 {
        if let Some(result) = join_three_segments(&segments, &norm_for_compare(dir_raw)) {
            return result;
        }
        return SegmentResult {
            title: fallback_title.to_string(),
            arc: None,
            prefix: None,
            movie_hint: false,
        };
    }
    if segments.len() == 2 && !epish {
        if let Some(result) = join_two_segments(&segments) {
            return result;
        }
    }
    SegmentResult {
        title: fallback_title.to_string(),
        arc: None,
        prefix: None,
        movie_hint: false,
    }
}

#[cfg(test)]
mod tests {
    use super::strip_trailing_tech;

    #[test]
    fn strips_trailing_groups_without_copying_the_segment() {
        let title = "日本語 [Title] — Arc";
        let input = format!("{title} [a[inner] (b(inner){}", "[tag]".repeat(4_000));
        let stripped = strip_trailing_tech(&input);
        assert_eq!(stripped, title);
        assert_eq!(stripped.as_ptr(), input.as_ptr());
        let unfinished = format!("{title}{}", "[".repeat(16_000));
        assert_eq!(strip_trailing_tech(&unfinished), unfinished);
    }
}
