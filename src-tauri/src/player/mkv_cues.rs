//! Small, bounded Matroska Cues reader used to propose repeated video regions.

use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

const TAIL_LIMIT: usize = 1024 * 1024;

fn vint(bytes: &[u8], at: usize, keep_marker: bool) -> Option<(u64, usize)> {
    let first = *bytes.get(at)?;
    let mut marker = 0x80_u8;
    let mut length = 1;
    while length <= 8 && first & marker == 0 {
        marker >>= 1;
        length += 1;
    }
    if length > 8 || at.checked_add(length)? > bytes.len() {
        return None;
    }
    let mut value = u64::from(if keep_marker {
        first
    } else {
        first & (marker - 1)
    });
    for byte in &bytes[at + 1..at + length] {
        value = value.checked_mul(256)?.checked_add(u64::from(*byte))?;
    }
    Some((value, length))
}

fn elements(bytes: &[u8], start: usize, end: usize) -> Option<Vec<(u64, usize, usize)>> {
    if start > end || end > bytes.len() {
        return None;
    }
    let mut out = Vec::new();
    let mut at = start;
    while at < end {
        let (id, id_len) = vint(bytes, at, true)?;
        let (size, size_len) = vint(bytes, at + id_len, false)?;
        let from = at.checked_add(id_len)?.checked_add(size_len)?;
        let to = from.checked_add(usize::try_from(size).ok()?)?;
        if to > end || to <= at {
            return None;
        }
        out.push((id, from, to));
        at = to;
    }
    Some(out)
}

fn integer(bytes: &[u8], from: usize, to: usize) -> Option<u64> {
    if to <= from || to - from > 8 {
        return None;
    }
    let mut value = 0_u64;
    for byte in bytes.get(from..to)? {
        value = value.checked_mul(256)?.checked_add(u64::from(*byte))?;
    }
    Some(value)
}

pub(super) fn read_cues(path: &Path, duration: f64) -> Option<Vec<(f64, u64)>> {
    if !path.extension()?.to_str()?.eq_ignore_ascii_case("mkv") {
        return None;
    }
    let mut file = std::fs::File::open(path).ok()?;
    let size = file.metadata().ok()?.len();
    if size < 4096 {
        return None;
    }
    let mut head = [0_u8; 256];
    file.read_exact(&mut head).ok()?;
    let segment_at = head
        .windows(4)
        .position(|bytes| bytes == [0x18, 0x53, 0x80, 0x67])?;
    let segment_data = segment_at
        .checked_add(4)?
        .checked_add(vint(&head, segment_at + 4, false)?.1)? as u64;
    let tail_len = size.min(TAIL_LIMIT as u64) as usize;
    file.seek(SeekFrom::Start(size - tail_len as u64)).ok()?;
    let mut tail = vec![0_u8; tail_len];
    file.read_exact(&mut tail).ok()?;
    let cues_at = tail
        .windows(4)
        .rposition(|bytes| bytes == [0x1c, 0x53, 0xbb, 0x6b])?;
    let (cues_size, size_len) = vint(&tail, cues_at + 4, false)?;
    let start = cues_at.checked_add(4)?.checked_add(size_len)?;
    let end = start.checked_add(usize::try_from(cues_size).ok()?)?;
    let mut rows = Vec::new();
    for (id, from, to) in elements(&tail, start, end)? {
        if id != 0xbb {
            continue;
        }
        let fields = elements(&tail, from, to)?;
        let time = fields.iter().find(|(id, _, _)| *id == 0xb3)?;
        let positions = fields.iter().find(|(id, _, _)| *id == 0xb7)?;
        let position_fields = elements(&tail, positions.1, positions.2)?;
        let cluster = position_fields.iter().find(|(id, _, _)| *id == 0xf1)?;
        let time = integer(&tail, time.1, time.2)? as f64 / 1000.0;
        let offset = segment_data.checked_add(integer(&tail, cluster.1, cluster.2)?)?;
        if offset >= size
            || rows
                .last()
                .is_some_and(|(previous, previous_offset): &(f64, u64)| {
                    time <= *previous || offset <= *previous_offset
                })
        {
            return None;
        }
        rows.push((time, offset));
    }
    if rows.len() < 90 || (rows.last()?.0 - duration).abs() > 5.0 {
        return None;
    }
    Some(rows)
}

fn profile(rows: &[(f64, u64)]) -> Vec<f64> {
    let duration = rows.last().map_or(0, |row| row.0.floor() as usize);
    let mut rates = Vec::with_capacity(duration);
    let mut cue = 0;
    for second in 0..duration {
        while cue + 2 < rows.len() && rows[cue + 1].0 <= second as f64 + 0.5 {
            cue += 1;
        }
        let dt = rows[cue + 1].0 - rows[cue].0;
        rates.push(if dt > 0.0 {
            (rows[cue + 1].1 - rows[cue].1) as f64 / dt
        } else {
            0.0
        });
    }
    rates
}

fn correlation(a: &[f64], b: &[f64], i: usize, j: usize, len: usize) -> f64 {
    let mut x = 0.0;
    let mut y = 0.0;
    let mut xx = 0.0;
    let mut yy = 0.0;
    let mut xy = 0.0;
    for k in 0..len {
        let left = a[i + k];
        let right = b[j + k];
        x += left;
        y += right;
        xx += left * left;
        yy += right * right;
        xy += left * right;
    }
    let n = len as f64;
    let va = xx - x * x / n;
    let vb = yy - y * y / n;
    if va <= 0.0 || vb <= 0.0 {
        0.0
    } else {
        (xy - x * y / n) / (va * vb).sqrt()
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct CueCandidate {
    pub first: f64,
    pub second: f64,
    pub score: f64,
    pub margin: f64,
}

pub(super) fn candidate(
    first: &[(f64, u64)],
    second: &[(f64, u64)],
    ending: bool,
) -> Option<CueCandidate> {
    let a = profile(first);
    let b = profile(second);
    if a.len() < 360 || b.len() < 360 {
        return None;
    }
    let start_a = if ending {
        a.len().saturating_sub(360)
    } else {
        0
    };
    let start_b = if ending {
        b.len().saturating_sub(360)
    } else {
        0
    };
    let end_a = if ending { a.len() } else { a.len().min(330) };
    let end_b = if ending { b.len() } else { b.len().min(330) };
    let mut scores = Vec::new();
    for i in start_a..end_a.saturating_sub(90) {
        for j in start_b..end_b.saturating_sub(90) {
            let score = correlation(&a, &b, i, j, 90);
            if score >= if ending { 0.3 } else { 0.5 } {
                scores.push((i, j, score));
            }
        }
    }
    scores.sort_unstable_by(|left, right| right.2.total_cmp(&left.2));
    let &(i, j, score) = scores.first()?;
    let runner_up = scores
        .iter()
        .find(|(other_i, other_j, _)| i.abs_diff(*other_i) > 12 || j.abs_diff(*other_j) > 12)
        .map_or(0.0, |row| row.2);
    Some(CueCandidate {
        first: i as f64,
        second: j as f64,
        score,
        margin: score - runner_up,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_or_missing_cues_are_ignored() {
        assert!(vint(&[0], 0, false).is_none());
        assert!(elements(&[0x81, 0x84, 1], 0, 3).is_none());
    }
}
