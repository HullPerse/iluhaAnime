use std::borrow::Cow;

pub fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000d}'
            | ' '
            | '\u{00a0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200a}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202f}'
            | '\u{205f}'
            | '\u{3000}'
            | '\u{feff}'
    )
}

pub fn js_trim(value: &str) -> &str {
    let start = value
        .char_indices()
        .find(|(_, ch)| !is_js_space(*ch))
        .map_or(value.len(), |(index, _)| index);
    if start == value.len() {
        return "";
    }
    let end = value
        .char_indices()
        .rev()
        .find(|(_, ch)| !is_js_space(*ch))
        .map_or(start, |(index, ch)| index + ch.len_utf8());
    &value[start..end]
}

pub fn is_ascii_digits(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_digit())
}

pub fn digits_in_range(value: &str, min: usize, max: usize) -> bool {
    (min..=max).contains(&value.len()) && value.bytes().all(|byte| byte.is_ascii_digit())
}

pub fn parse_digits(value: &str) -> u32 {
    value.parse::<u32>().unwrap_or(u32::MAX)
}

pub fn eq_ic(a: &str, b: &str) -> bool {
    a.eq_ignore_ascii_case(b)
}

pub fn contains_ignore_ascii_case(haystack: &str, needle_lower: &str) -> bool {
    if needle_lower.is_empty() {
        return true;
    }
    let haystack = haystack.as_bytes();
    let needle = needle_lower.as_bytes();
    if needle.len() > haystack.len() {
        return false;
    }
    haystack
        .windows(needle.len())
        .any(|window| window.eq_ignore_ascii_case(needle))
}

pub fn starts_with_ignore_ascii_case(value: &str, prefix_lower: &str) -> bool {
    value.len() >= prefix_lower.len()
        && value.as_bytes()[..prefix_lower.len()].eq_ignore_ascii_case(prefix_lower.as_bytes())
}

pub fn ends_with_ignore_ascii_case(value: &str, suffix_lower: &str) -> bool {
    value.len() >= suffix_lower.len()
        && value.as_bytes()[value.len() - suffix_lower.len()..]
            .eq_ignore_ascii_case(suffix_lower.as_bytes())
}

pub fn js_lower_cyr_he_x(value: &str) -> String {
    value
        .to_lowercase()
        .chars()
        .map(|ch| if ch == 'х' { 'x' } else { ch })
        .collect()
}

pub enum LowerText<'a> {
    Borrowed(&'a str),
    Stack([u8; 64], usize),
    Owned(String),
}

impl LowerText<'_> {
    pub fn as_str(&self) -> &str {
        match self {
            Self::Borrowed(value) => value,
            Self::Stack(buffer, length) => std::str::from_utf8(&buffer[..*length]).unwrap_or(""),
            Self::Owned(value) => value.as_str(),
        }
    }
}

pub fn lower_for_classify(value: &str) -> LowerText<'_> {
    if value.is_ascii() {
        if !value.bytes().any(|byte| byte.is_ascii_uppercase()) {
            return LowerText::Borrowed(value);
        }
        if value.len() <= 64 {
            let mut buffer = [0u8; 64];
            for (index, byte) in value.bytes().enumerate() {
                buffer[index] = byte.to_ascii_lowercase();
            }
            return LowerText::Stack(buffer, value.len());
        }
        return LowerText::Owned(value.to_ascii_lowercase());
    }
    LowerText::Owned(js_lower_cyr_he_x(value))
}

pub fn split_ws(value: &str) -> Vec<&str> {
    if value.is_empty() {
        return vec![""];
    }
    let mut parts = Vec::new();
    let mut start = 0usize;
    let mut in_space = false;
    let mut space_start = 0usize;
    for (index, ch) in value.char_indices() {
        if is_js_space(ch) {
            if !in_space {
                in_space = true;
                parts.push(&value[start..index]);
                space_start = index;
            }
        } else if in_space {
            in_space = false;
            start = index;
            let _ = space_start;
        }
    }
    if in_space {
        parts.push("");
    } else {
        parts.push(&value[start..]);
    }
    parts
}

pub fn normalize_dashes(value: &str) -> Cow<'_, str> {
    if !value
        .chars()
        .any(|ch| matches!(ch, '\u{2010}'..='\u{2015}' | '\u{2212}'))
    {
        return Cow::Borrowed(value);
    }
    Cow::Owned(
        value
            .chars()
            .map(|ch| {
                if matches!(ch, '\u{2010}'..='\u{2015}' | '\u{2212}') {
                    '-'
                } else {
                    ch
                }
            })
            .collect(),
    )
}

pub fn concat_with_sep_eq_ic(a: &str, b: &str, sep: Option<u8>, target_lower: &str) -> bool {
    let sep_len = usize::from(sep.is_some());
    if a.len() + b.len() + sep_len != target_lower.len() {
        return false;
    }
    let mut index = 0usize;
    for byte in a.bytes() {
        if !byte.eq_ignore_ascii_case(&target_lower.as_bytes()[index]) {
            return false;
        }
        index += 1;
    }
    if let Some(sep_byte) = sep {
        if target_lower.as_bytes()[index] != sep_byte {
            return false;
        }
        index += 1;
    }
    for byte in b.bytes() {
        if !byte.eq_ignore_ascii_case(&target_lower.as_bytes()[index]) {
            return false;
        }
        index += 1;
    }
    true
}

pub fn hash_str_pair(a: &str, b: &str) -> u64 {
    const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
    const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;
    let mut hash = FNV_OFFSET;
    for byte in a.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(FNV_PRIME);
    }
    hash ^= 0xff;
    hash = hash.wrapping_mul(FNV_PRIME);
    for byte in b.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(FNV_PRIME);
    }
    hash
}

pub fn hash_str(value: &str) -> u64 {
    hash_str_pair(value, "")
}

pub fn hash_str_pair_normalized_slash(a: &str, b: &str) -> u64 {
    const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
    const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;
    let mut hash = FNV_OFFSET;
    for byte in a.bytes() {
        let byte = if byte == b'\\' { b'/' } else { byte };
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(FNV_PRIME);
    }
    hash ^= 0xff;
    hash = hash.wrapping_mul(FNV_PRIME);
    for byte in b.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(FNV_PRIME);
    }
    hash
}

pub fn normalized_slash_eq(stored: &str, lookup_raw: &str) -> bool {
    stored.len() == lookup_raw.len()
        && stored.bytes().zip(lookup_raw.bytes()).all(|(left, right)| {
            let left = if left == b'\\' { b'/' } else { left };
            let right = if right == b'\\' { b'/' } else { right };
            left == right
        })
}
