//! On-demand comparison of the beginning and end of two local episodes.

#![allow(
    clippy::cast_possible_truncation,
    clippy::cast_precision_loss,
    clippy::cast_sign_loss,
    clippy::similar_names,
    clippy::too_many_lines
)]

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::AppHandle;
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

const BIN_SAMPLES: usize = 200;
const BINS_PER_SECOND: f64 = 10.0;
const OPENING_WINDOW_SECONDS: f64 = 330.0;
const ENDING_WINDOW_SECONDS: f64 = 360.0;
const MIN_EPISODE_SECONDS: f64 = 300.0;
const MIN_INTRO_SECONDS: f64 = 5.0;
const MAX_INTRO_SECONDS: f64 = 49.0;
const TYPICAL_OPENING_SECONDS: f64 = 50.0;
const MAX_OPENING_SECONDS: f64 = 120.0;
const MIN_ENDING_SECONDS: f64 = 20.0;
const MAX_ENDING_SECONDS: f64 = 120.0;
const OPENING_START_LIMIT_SECONDS: f64 = 240.0;
const OPENING_END_LIMIT_SECONDS: f64 = 330.0;
const ENDING_END_MIN_FROM_END_SECONDS: f64 = 330.0;
const INTRO_MAX_GAP_SECONDS: f64 = 15.0;
const MIN_CORRELATION: f64 = 0.90;
const LOCAL_BINS: usize = 50;
const LOCAL_MIN_CORRELATION: f64 = 0.88;
const EDGE_CORRELATION: f64 = 0.95;
const RAW_ALIGN_CORRELATION: f64 = 0.75;
const FINE_BINS: usize = 20;
const FINE_CORRELATION: f64 = 0.93;
const LOCAL_MIN_ACTIVE: f64 = 0.1;
const MAX_BRIDGE_BINS: usize = 40;
const SMOOTH_BINS: usize = 9;
const ENDING_MERGE_GAP_BINS: usize = 150;
const ENDING_START_MIN_FROM_END_SECONDS: f64 = 30.0;
const ACTIVE_THRESHOLD: f64 = -8.5;
const QUIET_THRESHOLD: f64 = -9.0;
const MIN_GAP_BINS: usize = 8;
const MIN_PIECE_BINS: usize = 50;
const MIN_ACTIVE_SHARE: f64 = 0.35;
const ENERGY_WINDOW_BINS: usize = 20;
const ENERGY_MIN_ACTIVE: f64 = 0.25;
const ENERGY_JUMP_THRESHOLD: f64 = 0.9;
const DB_NAMESPACE: &str = "episode_sections";
const RESULT_VERSION: &str = "v15";

static CACHE: OnceLock<Mutex<HashMap<String, Vec<DetectedSection>>>> = OnceLock::new();
static ACTIVE: OnceLock<Mutex<Option<(String, CancellationToken)>>> = OnceLock::new();
static PREFETCH: OnceLock<Mutex<Option<(u64, CancellationToken)>>> = OnceLock::new();
static NEXT_PREFETCH: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedSection {
    pub kind: String,
    pub start: f64,
    pub end: f64,
    pub confidence: f64,
}

#[derive(Clone, Copy, Debug)]
struct RepeatedRun {
    start_a: usize,
    end_a: usize,
    start_b: usize,
    end_b: usize,
    score: f64,
}

#[derive(Clone, Copy, Debug)]
struct Piece {
    start_a: usize,
    end_a: usize,
    start_b: usize,
    score: f64,
}

#[derive(Clone, Debug, Default)]
struct AudioTrackInfo {
    stream_index: Option<usize>,
    language: Option<String>,
    title: Option<String>,
}

#[derive(Clone, Debug)]
struct AudioPlan {
    pairs: Vec<(usize, usize)>,
    key: String,
}

fn local_file(path: &str) -> Result<(), String> {
    let file = Path::new(path);
    if !file.is_absolute() || !file.is_file() {
        return Err("opening detection requires an existing local file".into());
    }
    Ok(())
}

fn cache_key(path: &str, neighbor: &str) -> Result<String, String> {
    let stamp = |file: &str| -> Result<String, String> {
        let metadata = std::fs::metadata(file).map_err(|error| error.to_string())?;
        let modified = metadata
            .modified()
            .map_err(|error| error.to_string())?
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|error| error.to_string())?;
        Ok(format!("{file}:{}:{}", metadata.len(), modified.as_nanos()))
    };
    Ok(format!("{}|{}", stamp(path)?, stamp(neighbor)?))
}

fn section_cache_key(key: &str) -> String {
    use sha2::{Digest, Sha256};

    let raw = format!("{RESULT_VERSION}|{key}");
    if raw.len() <= crate::app_db::cache::MAX_CACHE_KEY_BYTES {
        return raw;
    }
    format!(
        "{RESULT_VERSION}|sha256:{}",
        hex::encode(Sha256::digest(raw.as_bytes()))
    )
}

struct AudioProbe {
    tracks: Vec<AudioTrackInfo>,
    duration: Option<f64>,
}

async fn probe_audio(
    ffprobe: &str,
    path: &str,
    cancel: CancellationToken,
) -> Result<AudioProbe, String> {
    let output = tokio::select! {
        result = tokio::time::timeout(
            Duration::from_secs(30),
            async {
                let mut command = Command::new(ffprobe);
                command
                    .args([
                        "-v",
                        "error",
                        "-select_streams",
                        "a",
                        "-show_entries",
                        "stream=index:stream_tags=language,title:format=duration",
                        "-of",
                        "json",
                        path,
                    ])
                    .kill_on_drop(true);
                #[cfg(windows)]
                command.creation_flags(0x0800_0000);
                command.output().await
            },
        ) => result,
        () = cancel.cancelled() => return Err("audio analysis cancelled".into()),
    }
    .map_err(|_| "audio track probe timed out".to_string())?
    .map_err(|error| format!("audio track probe failed: {error}"))?;
    if !output.status.success() {
        return Err("audio track probe failed".into());
    }
    let value: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("audio track probe parse failed: {error}"))?;
    let tracks = value
        .get("streams")
        .and_then(serde_json::Value::as_array)
        .map_or_default(|streams| {
            streams
                .iter()
                .map(|stream| {
                    let tags = stream.get("tags");
                    let tag = |name: &str| {
                        tags.and_then(|tags| tags.get(name))
                            .and_then(serde_json::Value::as_str)
                            .map(str::to_string)
                    };
                    AudioTrackInfo {
                        stream_index: stream
                            .get("index")
                            .and_then(serde_json::Value::as_u64)
                            .and_then(|index| usize::try_from(index).ok()),
                        language: tag("language"),
                        title: tag("title"),
                    }
                })
                .collect()
        });
    let duration = value
        .pointer("/format/duration")
        .and_then(serde_json::Value::as_str)
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value > 0.0);
    Ok(AudioProbe { tracks, duration })
}

async fn audio_tracks(
    ffprobe: &str,
    path: &str,
    cancel: CancellationToken,
) -> Result<Vec<AudioTrackInfo>, String> {
    Ok(probe_audio(ffprobe, path, cancel).await?.tracks)
}

fn audio_tag_eq(left: Option<&str>, right: Option<&str>) -> bool {
    matches!(
        (left, right),
        (Some(left), Some(right))
            if !left.trim().is_empty() && left.trim().eq_ignore_ascii_case(right.trim())
    )
}

fn is_original_audio(track: &AudioTrackInfo) -> bool {
    let language = track
        .language
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if matches!(language.as_str(), "ja" | "jpn" | "jp") {
        return true;
    }
    let title = track.title.as_deref().unwrap_or("").trim().to_lowercase();
    title.contains("japanese") || title.contains("япон") || title.contains("jpn")
}

fn audio_plan(
    tracks_a: &[AudioTrackInfo],
    tracks_b: &[AudioTrackInfo],
    selected_audio: Option<usize>,
) -> AudioPlan {
    if tracks_a.is_empty() || tracks_b.is_empty() {
        return AudioPlan {
            pairs: Vec::new(),
            key: "none".to_string(),
        };
    }
    if let (Some(left), Some(right)) = (
        tracks_a.iter().position(is_original_audio),
        tracks_b.iter().position(is_original_audio),
    ) {
        return AudioPlan {
            pairs: vec![(left, right)],
            key: format!("orig-{left}-{right}"),
        };
    }
    if let Some(index) = selected_audio.filter(|index| *index < tracks_a.len()) {
        let chosen = &tracks_a[index];
        let right = tracks_b
            .iter()
            .position(|track| {
                audio_tag_eq(chosen.language.as_deref(), track.language.as_deref())
                    && audio_tag_eq(chosen.title.as_deref(), track.title.as_deref())
            })
            .or_else(|| {
                tracks_b.iter().position(|track| {
                    audio_tag_eq(chosen.language.as_deref(), track.language.as_deref())
                })
            })
            .or_else(|| (index < tracks_b.len()).then_some(index));
        if let Some(right) = right {
            return AudioPlan {
                pairs: vec![(index, right)],
                key: format!("sel-{index}-{right}"),
            };
        }
    }
    let count = tracks_a.len().min(tracks_b.len());
    AudioPlan {
        pairs: (0..count).map(|index| (index, index)).collect(),
        key: "all".to_string(),
    }
}

async fn envelope(
    ffmpeg: &str,
    path: &str,
    from: f64,
    seconds: f64,
    track: usize,
    cancel: CancellationToken,
) -> Result<Vec<f64>, String> {
    let _permit = tokio::select! {
        result = crate::video::FFMPEG_SEM.acquire() => result.map_err(|error| error.to_string())?,
        () = cancel.cancelled() => return Err("audio analysis cancelled".into()),
    };
    let output = tokio::select! {
      result = tokio::time::timeout(
        Duration::from_secs(60),
        async {
            let mut command = Command::new(ffmpeg);
            command
                .args(["-nostdin", "-v", "error", "-ss"])
                .arg(format!("{from:.3}"))
                .args(["-i", path, "-map"])
                .arg(format!("0:a:{track}"))
                .args(["-vn", "-t"])
                .arg(format!("{seconds:.3}"))
                .args(["-ac", "1", "-ar", "2000", "-f", "s16le", "pipe:1"])
                .kill_on_drop(true);
            #[cfg(windows)]
            command.creation_flags(0x0800_0000);
            command.output().await
        },
      ) => result,
      () = cancel.cancelled() => return Err("audio analysis cancelled".into()),
    }
    .map_err(|_| "audio analysis timed out".to_string())?
    .map_err(|error| format!("audio analysis failed: {error}"))?;
    if !output.status.success() {
        return Err(format!("audio track {track} is not decodable"));
    }
    let mut bins = Vec::with_capacity(output.stdout.len() / (BIN_SAMPLES * 2));
    for chunk in output.stdout.as_chunks::<{ BIN_SAMPLES * 2 }>().0 {
        let energy: f64 = chunk
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| {
                let value = f64::from(i16::from_le_bytes([pair[0], pair[1]])) / 32768.0;
                value * value
            })
            .sum::<f64>()
            / BIN_SAMPLES as f64;
        bins.push((energy.sqrt() + 0.0001).ln());
    }
    Ok(bins)
}

fn prefix(values: &[f64]) -> (Vec<f64>, Vec<f64>) {
    let mut sum = vec![0.0; values.len() + 1];
    let mut square = vec![0.0; values.len() + 1];
    for (index, value) in values.iter().enumerate() {
        sum[index + 1] = sum[index] + value;
        square[index + 1] = square[index] + value * value;
    }
    (sum, square)
}

fn active_prefix(values: &[f64]) -> Vec<usize> {
    let mut out = vec![0_usize; values.len() + 1];
    for (index, value) in values.iter().enumerate() {
        out[index + 1] = out[index] + usize::from(*value > ACTIVE_THRESHOLD);
    }
    out
}

fn count_active(values: &[f64], from: usize, len: usize) -> usize {
    values[from..from + len]
        .iter()
        .filter(|value| **value > ACTIVE_THRESHOLD)
        .count()
}

fn pearson(
    first: &[f64],
    second: &[f64],
    left_start: usize,
    right_start: usize,
    len: usize,
) -> f64 {
    if len == 0 || left_start + len > first.len() || right_start + len > second.len() {
        return 0.0;
    }
    let mut sum_left = 0.0;
    let mut sum_right = 0.0;
    let mut sq_left = 0.0;
    let mut sq_right = 0.0;
    let mut cross = 0.0;
    for offset in 0..len {
        let left = first[left_start + offset];
        let right = second[right_start + offset];
        sum_left += left;
        sum_right += right;
        sq_left = left.mul_add(left, sq_left);
        sq_right = right.mul_add(right, sq_right);
        cross = left.mul_add(right, cross);
    }
    let count = len as f64;
    let va = sq_left - sum_left * sum_left / count;
    let vb = sq_right - sum_right * sum_right / count;
    if va <= 0.0 || vb <= 0.0 {
        0.0
    } else {
        (cross - sum_left * sum_right / count) / (va * vb).sqrt()
    }
}

fn overlap_len(left_start: usize, left_end: usize, right_start: usize, right_end: usize) -> usize {
    left_end
        .min(right_end)
        .saturating_sub(left_start.max(right_start))
}

fn smooth(values: &[f64]) -> Vec<f64> {
    let half = SMOOTH_BINS / 2;
    (0..values.len())
        .map(|index| {
            let from = index.saturating_sub(half);
            let to = (index + half + 1).min(values.len());
            values[from..to].iter().sum::<f64>() / (to - from) as f64
        })
        .collect()
}

fn find_repeated_runs(
    first: &[f64],
    second: &[f64],
    cancel: &CancellationToken,
) -> Result<Vec<RepeatedRun>, String> {
    if first.len() < LOCAL_BINS || second.len() < LOCAL_BINS {
        return Ok(Vec::new());
    }
    let first_smooth = smooth(first);
    let second_smooth = smooth(second);
    let first = first_smooth.as_slice();
    let second = second_smooth.as_slice();
    let (sum_a, sq_a) = prefix(first);
    let (sum_b, sq_b) = prefix(second);
    let active_a = active_prefix(first);
    let active_b = active_prefix(second);
    let max_shift = first.len().min(second.len()) as isize;
    let mut matched = Vec::new();
    let mut runs = Vec::new();
    let n = LOCAL_BINS as f64;
    let min_variance = n * 0.0005;
    let min_local_active = (n * LOCAL_MIN_ACTIVE).ceil() as usize;

    for shift in -max_shift..=max_shift {
        if cancel.is_cancelled() {
            return Err("audio analysis cancelled".into());
        }
        let i0 = if shift < 0 { (-shift) as usize } else { 0 };
        let j0 = if shift > 0 { shift as usize } else { 0 };
        let overlap = (first.len() - i0).min(second.len() - j0);
        if overlap < LOCAL_BINS {
            continue;
        }
        let count = overlap - LOCAL_BINS + 1;
        matched.clear();
        matched.resize(count, false);
        let mut product = 0.0;
        for offset in 0..LOCAL_BINS {
            product = first[i0 + offset].mul_add(second[j0 + offset], product);
        }
        for (offset, matched_slot) in matched.iter_mut().enumerate().take(count) {
            let i = i0 + offset;
            let j = j0 + offset;
            let sa = sum_a[i + LOCAL_BINS] - sum_a[i];
            let sb = sum_b[j + LOCAL_BINS] - sum_b[j];
            let va = sq_a[i + LOCAL_BINS] - sq_a[i] - sa * sa / n;
            let vb = sq_b[j + LOCAL_BINS] - sq_b[j] - sb * sb / n;
            if va >= min_variance && vb >= min_variance {
                let cov = product - sa * sb / n;
                let score = cov / (va * vb).sqrt();
                if score >= LOCAL_MIN_CORRELATION {
                    let active_left = active_a[i + LOCAL_BINS] - active_a[i];
                    let active_right = active_b[j + LOCAL_BINS] - active_b[j];
                    if active_left >= min_local_active && active_right >= min_local_active {
                        *matched_slot = true;
                    }
                }
            }
            if offset + 1 < count {
                product = first[i].mul_add(-second[j], product);
                product = first[i + LOCAL_BINS].mul_add(second[j + LOCAL_BINS], product);
            }
        }

        let mut index = 0;
        while index < count {
            if !matched[index] {
                index += 1;
                continue;
            }
            let first_window = index;
            let mut last_window = index;
            index += 1;
            let mut gap = 0_usize;
            while index < count {
                if matched[index] {
                    last_window = index;
                    gap = 0;
                } else {
                    gap += 1;
                    if gap > MAX_BRIDGE_BINS {
                        break;
                    }
                }
                index += 1;
            }
            let raw_start_a = i0 + first_window;
            let raw_end_a = i0 + last_window + LOCAL_BINS;
            let raw_start_b = j0 + first_window;
            let raw_end_b = j0 + last_window + LOCAL_BINS;
            let start_a = raw_start_a;
            let end_a = raw_end_a;
            let start_b = raw_start_b;
            let end_b = raw_end_b;
            if end_a <= start_a || end_a - start_a < LOCAL_BINS {
                continue;
            }
            let length = end_a - start_a;
            let active_left = active_a[end_a] - active_a[start_a];
            let active_right = active_b[end_b] - active_b[start_b];
            if (active_left as f64) < length as f64 * MIN_ACTIVE_SHARE
                || (active_right as f64) < length as f64 * MIN_ACTIVE_SHARE
            {
                continue;
            }
            let score = pearson(first, second, start_a, start_b, length);
            if score >= MIN_CORRELATION {
                runs.push(RepeatedRun {
                    start_a,
                    end_a,
                    start_b,
                    end_b,
                    score,
                });
            }
        }
    }

    runs.sort_by(|left, right| {
        (right.end_a - right.start_a)
            .cmp(&(left.end_a - left.start_a))
            .then_with(|| right.score.total_cmp(&left.score))
    });
    let mut kept: Vec<RepeatedRun> = Vec::new();
    for run in runs {
        let duplicate = kept.iter().any(|other| {
            let min_a = (run.end_a - run.start_a).min(other.end_a - other.start_a);
            let min_b = (run.end_b - run.start_b).min(other.end_b - other.start_b);
            let overlap_a = overlap_len(run.start_a, run.end_a, other.start_a, other.end_a);
            let overlap_b = overlap_len(run.start_b, run.end_b, other.start_b, other.end_b);
            overlap_a as f64 > min_a as f64 * 0.5 && overlap_b as f64 > min_b as f64 * 0.5
        });
        if !duplicate {
            kept.push(run);
        }
    }
    kept.sort_by_key(|run| run.start_a);
    Ok(kept)
}

fn quiet_split_ranges(first: &[f64], second: &[f64], run: &RepeatedRun) -> Vec<(usize, usize)> {
    let len = run.end_a - run.start_a;
    let mut cuts = Vec::new();
    let mut index = 0;
    while index < len {
        let quiet = first[run.start_a + index] <= QUIET_THRESHOLD
            && second[run.start_b + index] <= QUIET_THRESHOLD;
        if quiet {
            let gap_start = index;
            while index < len
                && first[run.start_a + index] <= QUIET_THRESHOLD
                && second[run.start_b + index] <= QUIET_THRESHOLD
            {
                index += 1;
            }
            if gap_start > 0 && index < len && index - gap_start >= MIN_GAP_BINS {
                cuts.push(index);
            }
        } else {
            index += 1;
        }
    }
    cuts.sort_unstable();
    cuts.dedup();
    let mut ranges = Vec::new();
    let mut from = 0;
    for cut in cuts {
        if cut > from {
            ranges.push((from, cut));
            from = cut;
        }
    }
    if from < len {
        ranges.push((from, len));
    }
    ranges
}

fn slice_piece(first: &[f64], second: &[f64], run: &RepeatedRun, from: usize, to: usize) -> Piece {
    let start_a = run.start_a + from;
    let end_a = run.start_a + to;
    let start_b = run.start_b + from;
    let score = pearson(first, second, start_a, start_b, end_a - start_a);
    Piece {
        start_a,
        end_a,
        start_b,
        score,
    }
}

fn trim_piece(first: &[f64], second: &[f64], piece: &Piece) -> Piece {
    let mut trimmed = *piece;
    let shift = trimmed.start_b as isize - trimmed.start_a as isize;
    while trimmed.end_a - trimmed.start_a > LOCAL_BINS
        && pearson(first, second, trimmed.start_a, trimmed.start_b, LOCAL_BINS) < EDGE_CORRELATION
    {
        trimmed.start_a += 1;
        trimmed.start_b += 1;
    }
    while trimmed.end_a - trimmed.start_a > LOCAL_BINS {
        let trailing_a = trimmed.end_a - LOCAL_BINS;
        let Ok(trailing_b) = usize::try_from(trailing_a as isize + shift) else {
            break;
        };
        if pearson(first, second, trailing_a, trailing_b, LOCAL_BINS) >= EDGE_CORRELATION {
            break;
        }
        trimmed.end_a -= 1;
    }
    trimmed.score = pearson(
        first,
        second,
        trimmed.start_a,
        trimmed.start_b,
        trimmed.end_a - trimmed.start_a,
    );
    trimmed
}

fn delta_pearson(
    first: &[f64],
    second: &[f64],
    left_start: usize,
    right_start: usize,
    len: usize,
) -> f64 {
    if len < 2 || left_start + len > first.len() || right_start + len > second.len() {
        return 0.0;
    }
    let mut sum_left = 0.0;
    let mut sum_right = 0.0;
    let mut sq_left = 0.0;
    let mut sq_right = 0.0;
    let mut cross = 0.0;
    for offset in 0..len - 1 {
        let left = first[left_start + offset + 1] - first[left_start + offset];
        let right = second[right_start + offset + 1] - second[right_start + offset];
        sum_left += left;
        sum_right += right;
        sq_left = left.mul_add(left, sq_left);
        sq_right = right.mul_add(right, sq_right);
        cross = left.mul_add(right, cross);
    }
    let count = (len - 1) as f64;
    let va = sq_left - sum_left * sum_left / count;
    let vb = sq_right - sum_right * sum_right / count;
    if va <= 0.0 || vb <= 0.0 {
        0.0
    } else {
        (cross - sum_left * sum_right / count) / (va * vb).sqrt()
    }
}

fn raw_envelopes_align(first: &[f64], second: &[f64], piece: &Piece) -> bool {
    delta_pearson(
        first,
        second,
        piece.start_a,
        piece.start_b,
        piece.end_a - piece.start_a,
    ) >= RAW_ALIGN_CORRELATION
}

fn fine_edge_ok(first: &[f64], second: &[f64], a: usize, b: usize) -> bool {
    if a + FINE_BINS > first.len() || b + FINE_BINS > second.len() {
        return false;
    }
    let min_variance = FINE_BINS as f64 * 0.0005;
    let variance = |values: &[f64], from: usize| {
        let n = FINE_BINS as f64;
        let sum: f64 = values[from..from + FINE_BINS].iter().sum();
        let square: f64 = values[from..from + FINE_BINS]
            .iter()
            .map(|value| value * value)
            .sum();
        (square - sum * sum / n).max(0.0)
    };
    variance(first, a) < min_variance
        || variance(second, b) < min_variance
        || pearson(first, second, a, b, FINE_BINS) >= FINE_CORRELATION
}

fn fine_trim(first: &[f64], second: &[f64], piece: Piece) -> Piece {
    let mut trimmed = piece;
    let shift = trimmed.start_b as isize - trimmed.start_a as isize;
    while trimmed.end_a - trimmed.start_a > MIN_PIECE_BINS
        && !fine_edge_ok(first, second, trimmed.start_a, trimmed.start_b)
    {
        trimmed.start_a += 1;
        trimmed.start_b += 1;
    }
    while trimmed.end_a - trimmed.start_a > MIN_PIECE_BINS {
        let Some(trailing_a) = trimmed.end_a.checked_sub(FINE_BINS) else {
            break;
        };
        let Ok(trailing_b) = usize::try_from(trailing_a as isize + shift) else {
            break;
        };
        if fine_edge_ok(first, second, trailing_a, trailing_b) {
            break;
        }
        trimmed.end_a -= 1;
    }
    trimmed.score = pearson(
        first,
        second,
        trimmed.start_a,
        trimmed.start_b,
        trimmed.end_a - trimmed.start_a,
    );
    trimmed
}

fn validated_piece(
    first: &[f64],
    second: &[f64],
    first_smooth: &[f64],
    second_smooth: &[f64],
    mut piece: Piece,
) -> Option<Piece> {
    let len = piece.end_a - piece.start_a;
    if len < MIN_PIECE_BINS {
        return None;
    }
    let score = pearson(
        first_smooth,
        second_smooth,
        piece.start_a,
        piece.start_b,
        len,
    );
    if score < MIN_CORRELATION {
        return None;
    }
    let active_first = count_active(first, piece.start_a, len);
    let active_second = count_active(second, piece.start_b, len);
    let share_first = active_first as f64 / len as f64;
    let share_second = active_second as f64 / len as f64;
    if share_first < MIN_ACTIVE_SHARE || share_second < MIN_ACTIVE_SHARE {
        return None;
    }
    piece.score = score;
    Some(piece)
}

fn best_piece(
    first: &[f64],
    second: &[f64],
    first_smooth: &[f64],
    second_smooth: &[f64],
    raw_piece: Piece,
) -> Option<Piece> {
    let raw_len = raw_piece.end_a - raw_piece.start_a;
    let long_raw = raw_len >= (TYPICAL_OPENING_SECONDS * BINS_PER_SECOND) as usize;
    let raw_trimmed = validated_piece(
        first,
        second,
        first_smooth,
        second_smooth,
        trim_piece(first, second, &raw_piece),
    );
    let smooth_trimmed = validated_piece(
        first,
        second,
        first_smooth,
        second_smooth,
        trim_piece(first_smooth, second_smooth, &raw_piece),
    );
    let raw_valid = validated_piece(first, second, first_smooth, second_smooth, raw_piece);
    let long_enough =
        |piece: &Piece| !long_raw || (piece.end_a - piece.start_a) * 10 >= raw_len * 7;
    let chosen = raw_trimmed
        .filter(long_enough)
        .map(|piece| (piece, true))
        .or_else(|| {
            smooth_trimmed
                .filter(long_enough)
                .map(|piece| (piece, false))
        })
        .or_else(|| raw_valid.map(|piece| (piece, true)))
        .or_else(|| raw_trimmed.map(|piece| (piece, true)))
        .or_else(|| smooth_trimmed.map(|piece| (piece, false)));
    chosen.map(|(piece, raw_based)| {
        if !raw_based || !raw_envelopes_align(first, second, &piece) {
            return piece;
        }
        let refined = fine_trim(first, second, piece);
        if refined.end_a - refined.start_a < MIN_PIECE_BINS {
            return piece;
        }
        validated_piece(first, second, first_smooth, second_smooth, refined).unwrap_or(piece)
    })
}

fn energy_split(
    first: &[f64],
    second: &[f64],
    start_a: usize,
    start_b: usize,
    length: usize,
    prefix_bins: (usize, usize),
    suffix_bins: (usize, usize),
) -> Option<usize> {
    let window = ENERGY_WINDOW_BINS;
    let min_active = (window as f64 * ENERGY_MIN_ACTIVE).ceil() as usize;
    let min_prefix = prefix_bins.0.max(window);
    let max_prefix = prefix_bins
        .1
        .min(length.saturating_sub(suffix_bins.0.max(window)));
    if min_prefix > max_prefix {
        return None;
    }
    let mut best: Option<(f64, usize)> = None;
    for prefix in min_prefix..=max_prefix {
        let suffix = length - prefix;
        if suffix < suffix_bins.0 || suffix > suffix_bins.1 || suffix < window {
            continue;
        }
        let before_a = start_a + prefix - window;
        let after_a = start_a + prefix;
        let before_b = start_b + prefix - window;
        let after_b = start_b + prefix;
        if count_active(first, before_a, window) < min_active
            || count_active(first, after_a, window) < min_active
            || count_active(second, before_b, window) < min_active
            || count_active(second, after_b, window) < min_active
        {
            continue;
        }
        let mean = |values: &[f64], from: usize| {
            values[from..from + window].iter().sum::<f64>() / window as f64
        };
        let diff_a = (mean(first, after_a) - mean(first, before_a)).abs();
        let diff_b = (mean(second, after_b) - mean(second, before_b)).abs();
        let jump = diff_a.min(diff_b);
        if jump >= ENERGY_JUMP_THRESHOLD && best.is_none_or(|(current, _)| jump > current) {
            best = Some((jump, prefix));
        }
    }
    best.map(|(_, prefix)| prefix)
}

fn opening_pieces_from_run(first: &[f64], second: &[f64], run: &RepeatedRun) -> Vec<Piece> {
    let mut pieces = Vec::new();
    let max_opening_bins = (MAX_OPENING_SECONDS * BINS_PER_SECOND) as usize;
    let min_opening_bins = (TYPICAL_OPENING_SECONDS * BINS_PER_SECOND) as usize;
    let min_intro_bins = (MIN_INTRO_SECONDS * BINS_PER_SECOND) as usize;
    let max_intro_bins = (MAX_INTRO_SECONDS * BINS_PER_SECOND) as usize;
    let first_smooth = smooth(first);
    let second_smooth = smooth(second);
    for (from, to) in quiet_split_ranges(first, second, run) {
        let mut ranges = vec![(from, to)];
        let len = to - from;
        if len < MIN_PIECE_BINS {
            continue;
        }
        if len > max_opening_bins {
            let cut = energy_split(
                first,
                second,
                run.start_a,
                run.start_b,
                run.end_a - run.start_a,
                (from + min_intro_bins, from + max_intro_bins),
                (min_opening_bins, max_opening_bins),
            )
            .or_else(|| {
                energy_split(
                    first,
                    second,
                    run.start_a,
                    run.start_b,
                    run.end_a - run.start_a,
                    (from + min_opening_bins, from + max_opening_bins),
                    (min_intro_bins, max_intro_bins),
                )
            });
            let Some(cut) = cut else {
                continue;
            };
            ranges = vec![(from, cut), (cut, to)];
        } else if len >= min_opening_bins && len <= max_opening_bins {
            if let Some(cut) = energy_split(
                first,
                second,
                run.start_a,
                run.start_b,
                run.end_a - run.start_a,
                (from + min_intro_bins, from + max_intro_bins),
                (min_opening_bins, max_opening_bins),
            ) {
                ranges = vec![(from, cut), (cut, to)];
            }
        }
        for (start, end) in ranges {
            if end - start < MIN_PIECE_BINS {
                continue;
            }
            let raw_piece = slice_piece(first, second, run, start, end);
            if let Some(piece) = best_piece(first, second, &first_smooth, &second_smooth, raw_piece)
            {
                pieces.push(piece);
            }
        }
    }
    pieces
}

fn section(kind: &str, piece: &Piece) -> DetectedSection {
    DetectedSection {
        kind: kind.to_string(),
        start: piece.start_a as f64 / BINS_PER_SECOND,
        end: piece.end_a as f64 / BINS_PER_SECOND,
        confidence: piece.score,
    }
}

fn build_opening_sections(pieces: Vec<Piece>) -> Vec<DetectedSection> {
    let seconds = |bins: usize| bins as f64 / BINS_PER_SECOND;
    let long_opening = pieces
        .iter()
        .filter(|piece| {
            let start = seconds(piece.start_a);
            let end = seconds(piece.end_a);
            let len = end - start;
            (TYPICAL_OPENING_SECONDS..=MAX_OPENING_SECONDS).contains(&len)
                && start <= OPENING_START_LIMIT_SECONDS
                && end <= OPENING_END_LIMIT_SECONDS
        })
        .min_by(|left, right| {
            left.start_a
                .cmp(&right.start_a)
                .then_with(|| right.score.total_cmp(&left.score))
        })
        .copied();
    if let Some(opening) = long_opening {
        let intro = pieces
            .iter()
            .filter(|piece| {
                let len = seconds(piece.end_a - piece.start_a);
                (MIN_INTRO_SECONDS..=MAX_INTRO_SECONDS).contains(&len)
                    && piece.end_a <= opening.start_a
                    && seconds(opening.start_a - piece.end_a) <= INTRO_MAX_GAP_SECONDS
            })
            .max_by(|left, right| {
                left.end_a
                    .cmp(&right.end_a)
                    .then_with(|| left.score.total_cmp(&right.score))
            })
            .copied();
        let mut sections = Vec::new();
        if let Some(intro) = intro {
            sections.push(section("intro", &intro));
        }
        sections.push(section("opening", &opening));
        return sections;
    }
    let short_opening = pieces
        .iter()
        .filter(|piece| {
            let start = seconds(piece.start_a);
            let end = seconds(piece.end_a);
            let len = end - start;
            (MIN_INTRO_SECONDS..=MAX_INTRO_SECONDS).contains(&len)
                && start <= OPENING_START_LIMIT_SECONDS
                && end <= OPENING_END_LIMIT_SECONDS
        })
        .min_by(|left, right| {
            left.start_a
                .cmp(&right.start_a)
                .then_with(|| right.score.total_cmp(&left.score))
        })
        .copied();
    short_opening.map_or_default(|opening| vec![section("opening", &opening)])
}

fn merge_ending_runs(
    first_smooth: &[f64],
    second_smooth: &[f64],
    runs: &[RepeatedRun],
) -> Vec<RepeatedRun> {
    let mut sorted = runs.to_vec();
    sorted.sort_by_key(|run| (run.start_b as isize - run.start_a as isize, run.start_a));
    let mut merged = sorted.clone();
    let mut index = 0;
    while index < sorted.len() {
        let start = index;
        let start_a = sorted[start].start_a;
        let start_b = sorted[start].start_b;
        let shift = start_b as isize - start_a as isize;
        let mut end_a = sorted[start].end_a;
        index += 1;
        while index < sorted.len() {
            let candidate = &sorted[index];
            let candidate_shift = candidate.start_b as isize - candidate.start_a as isize;
            if candidate_shift != shift || candidate.start_a > end_a + ENDING_MERGE_GAP_BINS {
                break;
            }
            end_a = end_a.max(candidate.end_a);
            index += 1;
        }
        let len = end_a - start_a;
        let end_b = start_b + len;
        if index > start + 1 && end_b <= second_smooth.len() {
            let score = pearson(first_smooth, second_smooth, start_a, start_b, len);
            if score >= MIN_CORRELATION {
                merged.push(RepeatedRun {
                    start_a,
                    end_a,
                    start_b,
                    end_b,
                    score,
                });
            }
        }
    }
    merged
}

fn find_ending_section(
    first: &[f64],
    second: &[f64],
    runs: &[RepeatedRun],
    from_a: f64,
    duration_a: f64,
) -> Option<DetectedSection> {
    let mut best: Option<DetectedSection> = None;
    let first_smooth = smooth(first);
    let second_smooth = smooth(second);
    let merged_runs = merge_ending_runs(&first_smooth, &second_smooth, runs);
    for run in &merged_runs {
        let mut ranges = quiet_split_ranges(first, second, run);
        let full = (0, run.end_a - run.start_a);
        if !ranges.contains(&full) {
            ranges.push(full);
        }
        for (from, to) in ranges {
            let raw_piece = slice_piece(first, second, run, from, to);
            let raw_len = (raw_piece.end_a - raw_piece.start_a) as f64 / BINS_PER_SECOND;
            let Some(mut piece) =
                best_piece(first, second, &first_smooth, &second_smooth, raw_piece)
            else {
                continue;
            };
            let len = (piece.end_a - piece.start_a) as f64 / BINS_PER_SECOND;
            if len < MIN_ENDING_SECONDS - 2.5 || len > MAX_ENDING_SECONDS {
                if (MIN_ENDING_SECONDS - 2.5..=MAX_ENDING_SECONDS).contains(&raw_len) {
                    let Some(fallback) =
                        validated_piece(first, second, &first_smooth, &second_smooth, raw_piece)
                    else {
                        continue;
                    };
                    piece = fallback;
                } else {
                    continue;
                }
            }
            let end = (from_a + piece.end_a as f64 / BINS_PER_SECOND).min(duration_a);
            let raw_start = from_a + piece.start_a as f64 / BINS_PER_SECOND;
            let start = if end - raw_start < MIN_ENDING_SECONDS {
                (end - MIN_ENDING_SECONDS).max(0.0)
            } else {
                raw_start
            };
            if end <= start
                || end < duration_a - ENDING_END_MIN_FROM_END_SECONDS
                || start > duration_a - ENDING_START_MIN_FROM_END_SECONDS
            {
                continue;
            }
            let section = DetectedSection {
                kind: "ending".to_string(),
                start,
                end,
                confidence: piece.score,
            };
            let better = best.as_ref().is_none_or(|current| {
                let len = section.end - section.start;
                let current_len = current.end - current.start;
                if (len - current_len).abs() > 2.0 {
                    len > current_len
                } else if (section.confidence - current.confidence).abs() > 0.001 {
                    section.confidence > current.confidence
                } else {
                    section.end > current.end
                }
            });
            if better {
                best = Some(section);
            }
        }
    }
    best
}

fn cancel_prefetch() {
    if let Some(prefetch) = PREFETCH.get() {
        let mut current = crate::sync_utils::lock_or_recover(prefetch, "section prefetch task");
        if let Some((_, token)) = current.take() {
            token.cancel();
        }
    }
}

#[tauri::command]
pub async fn detect_episode_sections(
    app: AppHandle,
    path: String,
    neighbor: String,
    request_id: String,
    selected_audio: Option<usize>,
) -> Result<Vec<DetectedSection>, String> {
    cancel_prefetch();
    let active = ACTIVE.get_or_init(|| Mutex::new(None));
    let cancel = CancellationToken::new();
    {
        let mut current = crate::sync_utils::lock_or_recover(active, "section detection task");
        if let Some((_, previous)) = current.take() {
            previous.cancel();
        }
        *current = Some((request_id.clone(), cancel.clone()));
    }
    let result =
        detect_episode_sections_in(&app, &path, &neighbor, selected_audio, cancel.clone()).await;
    let mut current = crate::sync_utils::lock_or_recover(active, "section detection task");
    if current.as_ref().is_some_and(|(id, _)| id == &request_id) {
        *current = None;
    }
    result
}

#[tauri::command]
pub async fn prefetch_episode_sections(
    app: AppHandle,
    path: String,
    neighbor: String,
    selected_audio: Option<usize>,
) -> Result<(), String> {
    if path == neighbor {
        return Ok(());
    }
    let id = NEXT_PREFETCH.fetch_add(1, Ordering::Relaxed);
    let cancel = CancellationToken::new();
    {
        let prefetch = PREFETCH.get_or_init(|| Mutex::new(None));
        let mut current = crate::sync_utils::lock_or_recover(prefetch, "section prefetch task");
        if let Some((_, previous)) = current.take() {
            previous.cancel();
        }
        *current = Some((id, cancel.clone()));
    }
    let foreground_busy = ACTIVE.get().is_some_and(|active| {
        crate::sync_utils::lock_or_recover(active, "section detection task").is_some()
    });
    if foreground_busy {
        let prefetch = PREFETCH.get_or_init(|| Mutex::new(None));
        let mut current = crate::sync_utils::lock_or_recover(prefetch, "section prefetch task");
        if current
            .as_ref()
            .is_some_and(|(current_id, _)| *current_id == id)
        {
            *current = None;
        }
        drop(current);
        return Ok(());
    }
    let result = detect_episode_sections_in(&app, &path, &neighbor, selected_audio, cancel).await;
    {
        let prefetch = PREFETCH.get_or_init(|| Mutex::new(None));
        let mut current = crate::sync_utils::lock_or_recover(prefetch, "section prefetch task");
        if current
            .as_ref()
            .is_some_and(|(current_id, _)| *current_id == id)
        {
            *current = None;
        }
    }
    result.map(|_| ())
}

#[tauri::command]
pub fn cancel_episode_sections(request_id: String) {
    let Some(active) = ACTIVE.get() else {
        return;
    };
    let mut current = crate::sync_utils::lock_or_recover(active, "section detection task");
    if current.as_ref().is_some_and(|(id, _)| id == &request_id) {
        if let Some((_, token)) = current.take() {
            token.cancel();
        }
    }
}

async fn analyze_pair(
    ffmpeg: &str,
    path: &str,
    neighbor: &str,
    duration_a: f64,
    duration_b: f64,
    pairs: &[(usize, usize)],
    cancel: CancellationToken,
) -> Result<Vec<DetectedSection>, String> {
    if pairs.is_empty() {
        return Ok(Vec::new());
    }
    let opening_a = duration_a.min(OPENING_WINDOW_SECONDS);
    let opening_b = duration_b.min(OPENING_WINDOW_SECONDS);
    let from_a = (duration_a - ENDING_WINDOW_SECONDS).max(0.0);
    let from_b = (duration_b - ENDING_WINDOW_SECONDS).max(0.0);

    let mut sections = Vec::new();
    let mut selected_pair = None;
    let mut best_opening_score = 0.0_f64;
    let mut last_error = None;
    let mut any_success = false;

    for &(track_a, track_b) in pairs {
        if cancel.is_cancelled() {
            return Err("audio analysis cancelled".into());
        }
        let pair = tokio::try_join!(
            envelope(ffmpeg, path, 0.0, opening_a, track_a, cancel.clone()),
            envelope(ffmpeg, neighbor, 0.0, opening_b, track_b, cancel.clone())
        );
        let (first_opening, second_opening) = match pair {
            Ok(values) => {
                any_success = true;
                values
            }
            Err(error) => {
                last_error = Some(error);
                continue;
            }
        };
        let match_cancel = cancel.clone();
        let found = tokio::task::spawn_blocking(move || -> Result<Vec<DetectedSection>, String> {
            let runs = find_repeated_runs(&first_opening, &second_opening, &match_cancel)?;
            let mut pieces = Vec::new();
            for run in &runs {
                pieces.extend(opening_pieces_from_run(
                    &first_opening,
                    &second_opening,
                    run,
                ));
            }
            Ok(build_opening_sections(pieces))
        })
        .await
        .map_err(|error| format!("audio analysis task: {error}"))??;
        if !found.is_empty() {
            let score = found
                .iter()
                .map(|section| section.confidence)
                .fold(0.0_f64, f64::max);
            if score > best_opening_score {
                best_opening_score = score;
                sections = found;
                selected_pair = Some((track_a, track_b));
            }
        }
    }

    let mut order: Vec<(usize, usize)> = selected_pair.into_iter().collect();
    for pair in pairs {
        if !order.contains(pair) {
            order.push(*pair);
        }
    }
    let mut best_ending: Option<DetectedSection> = None;
    for (track_a, track_b) in order {
        if cancel.is_cancelled() {
            return Err("audio analysis cancelled".into());
        }
        let pair = tokio::try_join!(
            envelope(
                ffmpeg,
                path,
                from_a,
                duration_a - from_a,
                track_a,
                cancel.clone()
            ),
            envelope(
                ffmpeg,
                neighbor,
                from_b,
                duration_b - from_b,
                track_b,
                cancel.clone()
            )
        );
        let (first_ending, second_ending) = match pair {
            Ok(values) => {
                any_success = true;
                values
            }
            Err(error) => {
                last_error = Some(error);
                continue;
            }
        };
        let ending_cancel = cancel.clone();
        let ending =
            tokio::task::spawn_blocking(move || -> Result<Option<DetectedSection>, String> {
                let runs = find_repeated_runs(&first_ending, &second_ending, &ending_cancel)?;
                Ok(find_ending_section(
                    &first_ending,
                    &second_ending,
                    &runs,
                    from_a,
                    duration_a,
                ))
            })
            .await
            .map_err(|error| format!("audio analysis task: {error}"))??;
        if let Some(ending) = ending {
            let better = best_ending.as_ref().is_none_or(|current| {
                ending.confidence > current.confidence
                    || ((ending.confidence - current.confidence).abs() <= 0.001
                        && ending.end > current.end)
            });
            if better {
                best_ending = Some(ending);
            }
        }
    }
    if let Some(ending) = best_ending {
        if sections
            .iter()
            .all(|other| ending.start >= other.end + 30.0)
        {
            sections.push(ending);
        }
    }

    if !any_success {
        return Err(last_error.unwrap_or_else(|| "no audio tracks could be analyzed".into()));
    }
    if cancel.is_cancelled() {
        return Err("audio analysis cancelled".into());
    }
    sections.sort_by(|left, right| left.start.total_cmp(&right.start));
    Ok(sections)
}

async fn detect_episode_sections_in(
    app: &AppHandle,
    path: &str,
    neighbor: &str,
    selected_audio: Option<usize>,
    cancel: CancellationToken,
) -> Result<Vec<DetectedSection>, String> {
    local_file(path)?;
    local_file(neighbor)?;
    if path == neighbor {
        return Ok(Vec::new());
    }
    let ffprobe = crate::video::ffprobe_exe(app);
    let default_track = || vec![AudioTrackInfo::default()];
    let tracks_a = audio_tracks(&ffprobe, path, cancel.clone())
        .await
        .unwrap_or_else(|_| default_track());
    let tracks_b = audio_tracks(&ffprobe, neighbor, cancel.clone())
        .await
        .unwrap_or_else(|_| default_track());
    let plan = audio_plan(&tracks_a, &tracks_b, selected_audio);
    if plan.pairs.is_empty() {
        return Ok(Vec::new());
    }
    detect_with_plan(app, path, neighbor, plan, None, cancel).await
}

struct NativeSectionProbe {
    audio: NativeSectionAudio,
    durations: (f64, f64),
}

fn tag(value: &Option<String>) -> bool {
    value
        .as_ref()
        .is_some_and(|text| !text.trim().is_empty() && !text.eq_ignore_ascii_case("und"))
}

fn audio_language_eq(left: Option<&str>, right: Option<&str>) -> bool {
    #[cfg(windows)]
    use iluha_native_player::normalize_track_language as normalize;
    #[cfg(not(windows))]
    let normalize = |value: &str| value.trim().to_ascii_lowercase();

    left.zip(right).is_some_and(|(left, right)| {
        let left = normalize(left);
        !left.is_empty() && left == normalize(right)
    })
}

fn tags_conflict(
    provided: &Option<String>,
    probed: &Option<String>,
    same: impl FnOnce(Option<&str>, Option<&str>) -> bool,
) -> bool {
    tag(provided) && tag(probed) && !same(provided.as_deref(), probed.as_deref())
}

fn unique_track(
    tracks: &[AudioTrackInfo],
    matches: impl Fn(&AudioTrackInfo) -> bool,
) -> Option<usize> {
    let mut candidates = tracks
        .iter()
        .enumerate()
        .filter(|(_, track)| matches(track));
    let (index, _) = candidates.next()?;
    candidates.next().is_none().then_some(index)
}

fn identity_matches(track: &AudioTrackInfo, language: Option<&str>, title: Option<&str>) -> bool {
    let language_ok = language.is_none_or(|language| {
        tag(&track.language) && audio_language_eq(Some(language), track.language.as_deref())
    });
    let title_ok = title
        .is_none_or(|title| tag(&track.title) && audio_tag_eq(Some(title), track.title.as_deref()));
    language_ok && title_ok
}

fn match_neighbor_track(
    chosen: &AudioTrackInfo,
    tracks: &[AudioTrackInfo],
    single_left: bool,
) -> Option<usize> {
    let same_language = |other: &AudioTrackInfo| {
        tag(&chosen.language)
            && audio_language_eq(chosen.language.as_deref(), other.language.as_deref())
    };
    let same_title =
        |other: &AudioTrackInfo| audio_tag_eq(chosen.title.as_deref(), other.title.as_deref());
    unique_track(tracks, |other| same_language(other) && same_title(other))
        .or_else(|| {
            unique_track(tracks, &same_language).filter(|&index| {
                same_title(&tracks[index]) || !tag(&chosen.title) || !tag(&tracks[index].title)
            })
        })
        .or_else(|| {
            unique_track(tracks, |other| {
                same_title(other) && (!tag(&chosen.language) || !tag(&other.language))
            })
        })
        .or_else(|| {
            let [other] = tracks else { return None };
            (single_left
                && (!tag(&chosen.language) || !tag(&other.language) || same_language(other))
                && (!tag(&chosen.title) || !tag(&other.title) || same_title(other)))
            .then_some(0)
        })
}

fn select_left_track(
    tracks: &[AudioTrackInfo],
    selection: &NativeAudioSelection,
    strict_tags: bool,
) -> Option<usize> {
    match selection {
        NativeAudioSelection::Stream {
            index,
            language,
            title,
        } => {
            let selected = if let Some(index) = *index {
                let mut matches = tracks
                    .iter()
                    .enumerate()
                    .filter(|(_, track)| track.stream_index == Some(index));
                let (selected, _) = matches.next()?;
                if matches.next().is_some() {
                    return None;
                }
                selected
            } else if tracks.len() == 1 {
                0
            } else {
                let language = language.as_deref().filter(|value| !value.trim().is_empty());
                let title = title.as_deref().filter(|value| !value.trim().is_empty());
                if language.is_none() && title.is_none() {
                    return None;
                }
                return unique_track(tracks, |track| {
                    identity_matches(track, language, title)
                        && (language.is_some_and(|_| tag(&track.language))
                            || title.is_some_and(|_| tag(&track.title)))
                });
            };
            if strict_tags
                && (tags_conflict(language, &tracks[selected].language, audio_language_eq)
                    || tags_conflict(title, &tracks[selected].title, audio_tag_eq))
            {
                return None;
            }
            Some(selected)
        }
        NativeAudioSelection::Identity { language, title } => {
            let language = language.as_deref().filter(|value| !value.trim().is_empty());
            let title = title.as_deref().filter(|value| !value.trim().is_empty());
            if language.is_none() && title.is_none() {
                return None;
            }
            unique_track(tracks, |track| {
                identity_matches(track, language, title)
                    && (language.is_some_and(|_| tag(&track.language))
                        || title.is_some_and(|_| tag(&track.title)))
            })
        }
    }
}

fn external_audio_compatible(video_duration: f64, audio_duration: f64, delay: f64) -> bool {
    if !video_duration.is_finite()
        || !audio_duration.is_finite()
        || !delay.is_finite()
        || video_duration < MIN_EPISODE_SECONDS
        || audio_duration <= 0.0
        || delay.abs() > 30.0
    {
        return false;
    }
    let tolerance = (video_duration * 0.005).max(3.0);
    (video_duration - audio_duration).abs() <= tolerance
        || ((audio_duration + delay) - video_duration).abs() <= tolerance
}

fn shifted_sections(
    sections: Vec<DetectedSection>,
    delay: f64,
    video_duration: f64,
) -> Vec<DetectedSection> {
    sections
        .into_iter()
        .filter_map(|mut section| {
            if !section.start.is_finite() || !section.end.is_finite() {
                return None;
            }
            section.start += delay;
            section.end += delay;
            (section.start >= 0.0
                && section.start < video_duration + 0.1
                && section.end > section.start
                && section.end <= video_duration + 0.1)
                .then_some(section)
        })
        .collect()
}

pub(super) enum NativeAudioSelection {
    Stream {
        index: Option<usize>,
        language: Option<String>,
        title: Option<String>,
    },
    Identity {
        language: Option<String>,
        title: Option<String>,
    },
}

pub(super) struct NativeExternalAudio {
    pub path: String,
    pub video_path: String,
    pub delay_millis: i64,
}

pub(super) struct NativeSectionAudio {
    pub selection: NativeAudioSelection,
    pub external: Option<NativeExternalAudio>,
    pub cut_key: String,
    pub still_current: Arc<dyn Fn() -> bool + Send + Sync>,
}

pub(super) async fn detect_native_sections(
    app: &AppHandle,
    path: &str,
    neighbor: &str,
    audio: NativeSectionAudio,
    cancel: CancellationToken,
) -> Result<Vec<DetectedSection>, String> {
    let ffprobe = crate::video::ffprobe_exe(app);
    let video_probe = async {
        match &audio.external {
            Some(external) => Ok::<_, String>(Some(
                probe_audio(&ffprobe, &external.video_path, cancel.clone()).await?,
            )),
            None => Ok(None),
        }
    };
    let (left, right, video) = tokio::try_join!(
        probe_audio(&ffprobe, path, cancel.clone()),
        probe_audio(&ffprobe, neighbor, cancel.clone()),
        video_probe,
    )?;
    let Some(a) = select_left_track(&left.tracks, &audio.selection, audio.external.is_some())
    else {
        return Ok(Vec::new());
    };
    let Some(b) = match_neighbor_track(&left.tracks[a], &right.tracks, left.tracks.len() == 1)
    else {
        return Ok(Vec::new());
    };
    let durations = if let Some(external) = &audio.external {
        let Some(video_duration) = video.as_ref().and_then(|probe| probe.duration) else {
            return Ok(Vec::new());
        };
        let Some(audio_duration) = left.duration else {
            return Ok(Vec::new());
        };
        let delay = external.delay_millis as f64 / 1000.0;
        if !external_audio_compatible(video_duration, audio_duration, delay) {
            return Ok(Vec::new());
        }
        let Some(neighbor_duration) = right.duration else {
            return Ok(Vec::new());
        };
        (video_duration, neighbor_duration)
    } else {
        let Some(durations) = left.duration.zip(right.duration) else {
            return Ok(Vec::new());
        };
        durations
    };
    let delay_key = audio
        .external
        .as_ref()
        .map_or(0, |external| external.delay_millis);
    let plan = AudioPlan {
        pairs: vec![(a, b)],
        key: format!("native-v2:{}:{a}:{b}:{delay_key}", audio.cut_key),
    };
    detect_with_plan(
        app,
        path,
        neighbor,
        plan,
        Some(NativeSectionProbe { audio, durations }),
        cancel,
    )
    .await
}

async fn detect_with_plan(
    app: &AppHandle,
    path: &str,
    neighbor: &str,
    plan: AudioPlan,
    native: Option<NativeSectionProbe>,
    cancel: CancellationToken,
) -> Result<Vec<DetectedSection>, String> {
    if cancel.is_cancelled() {
        return Err("audio analysis cancelled".into());
    }
    let key = format!("{}|{}", cache_key(path, neighbor)?, plan.key);
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(result) =
        crate::sync_utils::lock_or_recover(cache, "section detection cache").get(&key)
    {
        return Ok(result.clone());
    }
    let db_key = section_cache_key(&key);
    if let Ok(Some(payload)) = crate::app_db::read_cached_payload(app, DB_NAMESPACE, &db_key) {
        if let Ok(result) = serde_json::from_str::<Vec<DetectedSection>>(&payload) {
            let mut entries = crate::sync_utils::lock_or_recover(cache, "section detection cache");
            if entries.len() >= 32 {
                entries.clear();
            }
            entries.insert(key.clone(), result.clone());
            drop(entries);
            return Ok(result);
        }
    }
    let (duration_a, duration_b) = if let Some(native) = &native {
        native.durations
    } else {
        tokio::try_join!(
            crate::video::get_video_duration(app, path),
            crate::video::get_video_duration(app, neighbor)
        )?
    };
    if duration_a < MIN_EPISODE_SECONDS || duration_b < MIN_EPISODE_SECONDS {
        return Ok(Vec::new());
    }
    let ffmpeg = crate::video::ffmpeg_exe(app);
    let mut sections = analyze_pair(
        &ffmpeg,
        path,
        neighbor,
        duration_a,
        duration_b,
        &plan.pairs,
        cancel.clone(),
    )
    .await?;
    if let Some(delay) = native.as_ref().and_then(|native| {
        native
            .audio
            .external
            .as_ref()
            .map(|external| external.delay_millis as f64 / 1000.0)
    }) {
        sections = shifted_sections(sections, delay, duration_a);
    }

    if let Some(native) = native {
        let validate = native.audio.still_current;
        if cancel.is_cancelled()
            || !tokio::task::spawn_blocking(move || validate())
                .await
                .unwrap_or(false)
        {
            return Ok(Vec::new());
        }
    }
    if cancel.is_cancelled() {
        return Err("audio analysis cancelled".into());
    }
    {
        let mut entries = crate::sync_utils::lock_or_recover(cache, "section detection cache");
        if entries.len() >= 32 {
            entries.clear();
        }
        entries.insert(key, sections.clone());
    }
    if let Ok(payload) = serde_json::to_string(&sections) {
        let app_for_cache = app.clone();
        let _ = tokio::task::spawn_blocking(move || {
            let _ = crate::app_db::put_app_cache(
                app_for_cache,
                DB_NAMESPACE.to_string(),
                db_key,
                payload,
                None,
            );
        })
        .await;
    }
    Ok(sections)
}

#[cfg(test)]
mod tests {
    use super::{
        analyze_pair, audio_plan, build_opening_sections, find_ending_section, find_repeated_runs,
        opening_pieces_from_run, AudioTrackInfo, DetectedSection, BINS_PER_SECOND,
    };
    use tokio_util::sync::CancellationToken;

    fn pattern(len: usize, seed: usize, base: f64) -> Vec<f64> {
        let mut state = seed.wrapping_mul(0x9E37_79B9).wrapping_add(17);
        (0..len)
            .map(|_| {
                state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let value = f64::from((state >> 16) as u16 % 1000) / 1000.0;
                value.mul_add(1.8, base)
            })
            .collect()
    }

    fn opening_sections(first: &[f64], second: &[f64]) -> Vec<DetectedSection> {
        let runs = find_repeated_runs(first, second, &CancellationToken::new()).expect("runs");
        let mut pieces = Vec::new();
        for run in &runs {
            pieces.extend(opening_pieces_from_run(first, second, run));
        }
        build_opening_sections(pieces)
    }

    #[test]
    fn finds_intro_before_opening() {
        let mut first = pattern(200, 1, -2.5);
        first.extend(std::iter::repeat_n(-9.2, 30));
        first.extend(pattern(900, 2, -0.8));
        first.extend(pattern(400, 3, -2.0));
        let mut second = first[..1130].to_vec();
        second.extend(pattern(400, 4, -2.0));
        let sections = opening_sections(&first, &second);
        let intro = sections
            .iter()
            .find(|section| section.kind == "intro")
            .expect("intro");
        let opening = sections
            .iter()
            .find(|section| section.kind == "opening")
            .expect("opening");
        assert!((intro.start - 0.0).abs() < 0.5, "{intro:?}");
        assert!((intro.end - 23.0).abs() < 0.5, "{intro:?}");
        assert!((opening.start - 23.0).abs() < 0.5, "{opening:?}");
        assert!((opening.end - 113.0).abs() < 0.5, "{opening:?}");
    }

    #[test]
    fn short_repeat_becomes_opening_without_long_opening() {
        let mut first = pattern(100, 5, -2.0);
        first.extend(pattern(200, 6, -0.8));
        first.extend(pattern(500, 7, -2.0));
        let mut second = pattern(100, 8, -2.0);
        second.extend(pattern(200, 6, -0.8));
        second.extend(pattern(500, 9, -2.0));
        let sections = opening_sections(&first, &second);
        assert_eq!(sections.len(), 1, "{sections:?}");
        assert_eq!(sections[0].kind, "opening");
        assert!((sections[0].start - 10.0).abs() < 0.5, "{sections:?}");
        assert!((sections[0].end - 30.0).abs() < 0.5, "{sections:?}");
    }

    #[test]
    fn glued_intro_and_opening_split_by_energy_jump() {
        let mut first = pattern(200, 11, -3.2);
        first.extend(pattern(900, 12, -0.6));
        first.extend(pattern(400, 13, -2.0));
        let mut second = first[..1100].to_vec();
        second.extend(pattern(400, 14, -2.0));
        let sections = opening_sections(&first, &second);
        let intro = sections
            .iter()
            .find(|section| section.kind == "intro")
            .expect("intro");
        let opening = sections
            .iter()
            .find(|section| section.kind == "opening")
            .expect("opening");
        assert!((intro.end - 20.0).abs() < 1.5, "{sections:?}");
        assert!((opening.start - 20.0).abs() < 1.5, "{sections:?}");
        assert!((opening.end - 110.0).abs() < 1.5, "{sections:?}");
    }

    #[test]
    fn finds_ending_near_file_end() {
        let first = pattern(900, 15, -0.8);
        let mut second = pattern(900, 16, -0.8);
        let second_tail = &first[200..800];
        second[200..800].copy_from_slice(second_tail);
        let runs = find_repeated_runs(&first, &second, &CancellationToken::new()).expect("runs");
        let duration = 1000.0;
        let from_a = duration - 90.0;
        let ending = find_ending_section(&first, &second, &runs, from_a, duration).expect("ending");
        assert_eq!(ending.kind, "ending");
        assert!((ending.start - (from_a + 20.0)).abs() < 1.0, "{ending:?}");
        assert!((ending.end - (from_a + 80.0)).abs() < 1.0, "{ending:?}");
    }

    #[test]
    fn converts_bins_to_seconds() {
        let piece = super::Piece {
            start_a: 20,
            end_a: 120,
            start_b: 0,
            score: 1.0,
        };
        let sections = build_opening_sections(vec![piece]);
        assert_eq!(sections.len(), 1);
        assert!((sections[0].start - 2.0).abs() < f64::EPSILON);
        assert!((sections[0].end - 12.0).abs() < f64::EPSILON);
        assert!((BINS_PER_SECOND - 10.0).abs() < f64::EPSILON);
    }

    fn ffprobe_duration(path: &str) -> f64 {
        let output = std::process::Command::new("ffprobe")
            .args([
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=nw=1:nk=1",
                path,
            ])
            .output()
            .expect("ffprobe");
        assert!(output.status.success());
        String::from_utf8(output.stdout)
            .unwrap()
            .trim()
            .parse::<f64>()
            .unwrap()
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    #[ignore = "requires local media supplied through ILUHA_DETECT_PAIRS_JSON"]
    async fn local_media_smoke() {
        let pairs: Vec<[String; 2]> =
            serde_json::from_str(&std::env::var("ILUHA_DETECT_PAIRS_JSON").expect("media pairs"))
                .expect("JSON pairs");
        for [first, second] in pairs {
            let start = std::time::Instant::now();
            let duration_a = ffprobe_duration(&first);
            let duration_b = ffprobe_duration(&second);
            let cancel = CancellationToken::new();
            let tracks_a = super::audio_tracks("ffprobe", &first, cancel.clone())
                .await
                .expect("tracks a");
            let tracks_b = super::audio_tracks("ffprobe", &second, cancel.clone())
                .await
                .expect("tracks b");
            let plan = audio_plan(&tracks_a, &tracks_b, None);
            let sections = analyze_pair(
                "ffmpeg",
                &first,
                &second,
                duration_a,
                duration_b,
                &plan.pairs,
                cancel,
            )
            .await
            .expect("sections");
            println!(
                "{first} | durations {duration_a:.1}/{duration_b:.1} | tracks {:?} | sections {sections:?} | {:?}",
                plan.key,
                start.elapsed()
            );
        }
    }

    fn track(language: &str) -> AudioTrackInfo {
        AudioTrackInfo {
            stream_index: None,
            language: Some(language.to_string()),
            title: None,
        }
    }

    #[test]
    fn prefers_the_original_japanese_track_when_both_files_have_it() {
        let first = vec![track("rus"), track("jpn"), track("eng")];
        let second = vec![track("rus"), track("jpn")];
        let plan = audio_plan(&first, &second, Some(0));
        assert_eq!(plan.pairs, vec![(1, 1)]);
        assert_eq!(plan.key, "orig-1-1");
    }

    #[test]
    fn falls_back_to_the_selected_track_by_language() {
        let first = vec![track("rus"), track("eng")];
        let second = vec![track("eng"), track("rus")];
        let plan = audio_plan(&first, &second, Some(1));
        assert_eq!(plan.pairs, vec![(1, 0)]);
        assert_eq!(plan.key, "sel-1-0");
    }

    #[test]
    fn keeps_all_tracks_when_neither_original_nor_selected_is_known() {
        let first = vec![track("rus"), track("eng")];
        let second = vec![track("rus"), track("eng")];
        let plan = audio_plan(&first, &second, None);
        assert_eq!(plan.pairs, vec![(0, 0), (1, 1)]);
        assert_eq!(plan.key, "all");
    }

    fn detailed_track(index: usize, language: &str, title: &str) -> AudioTrackInfo {
        AudioTrackInfo {
            stream_index: Some(index),
            language: Some(language.to_string()),
            title: Some(title.to_string()),
        }
    }

    #[test]
    fn selects_the_neighbor_track_by_unique_language_and_title() {
        let left = detailed_track(1, "jpn", "Main");
        let right = vec![
            detailed_track(2, "rus", "Dub A"),
            detailed_track(3, "jpn", "Main"),
            detailed_track(4, "jpn", "Commentary"),
        ];
        assert_eq!(super::match_neighbor_track(&left, &right, false), Some(1));
        let ambiguous = vec![
            detailed_track(2, "jpn", "Main"),
            detailed_track(3, "jpn", "Main"),
        ];
        assert_eq!(super::match_neighbor_track(&left, &ambiguous, false), None);
    }

    #[test]
    fn external_track_selection_rejects_ambiguity_and_conflicting_tags() {
        let tracks = vec![
            detailed_track(0, "jpn", "Main"),
            detailed_track(1, "rus", "Dub"),
        ];
        let external = |index, language: &str, title: &str| super::NativeAudioSelection::Stream {
            index,
            language: (!language.is_empty()).then(|| language.to_string()),
            title: (!title.is_empty()).then(|| title.to_string()),
        };
        assert_eq!(
            super::select_left_track(&tracks, &external(Some(1), "rus", "Dub"), true),
            Some(1)
        );
        // Missing stream index is resolved only from unique metadata.
        assert_eq!(
            super::select_left_track(&tracks, &external(None, "rus", "Dub"), true),
            Some(1)
        );
        assert_eq!(
            super::select_left_track(&tracks, &external(None, "", ""), true),
            None
        );
        let ambiguous = vec![
            detailed_track(0, "rus", "Dub"),
            detailed_track(1, "rus", "Dub"),
        ];
        assert_eq!(
            super::select_left_track(&ambiguous, &external(None, "rus", "Dub"), true),
            None
        );
        // A conflicting libmpv label suppresses a wrong stream mapping.
        assert_eq!(
            super::select_left_track(&tracks, &external(Some(1), "jpn", "Main"), true),
            None
        );
        let identity = super::NativeAudioSelection::Identity {
            language: Some("eng".into()),
            title: None,
        };
        assert_eq!(super::select_left_track(&tracks, &identity, false), None);
        let unique = super::NativeAudioSelection::Identity {
            language: Some(if cfg!(windows) { "ja" } else { "jpn" }.into()),
            title: None,
        };
        assert_eq!(super::select_left_track(&tracks, &unique, false), Some(0));
    }

    #[test]
    fn external_audio_requires_matching_duration_and_bounded_delay() {
        assert!(super::external_audio_compatible(1400.0, 1400.5, 0.0));
        assert!(super::external_audio_compatible(1400.0, 1398.0, 2.0));
        assert!(!super::external_audio_compatible(1400.0, 1200.0, 0.0));
        assert!(!super::external_audio_compatible(1400.0, 1400.0, 31.0));
        assert!(!super::external_audio_compatible(1400.0, f64::NAN, 0.0));
        assert!(!super::external_audio_compatible(200.0, 200.0, 0.0));
    }

    #[test]
    fn external_delay_maps_sections_to_the_video_timeline() {
        let source = |kind: &str, start: f64, end: f64| DetectedSection {
            kind: kind.to_string(),
            start,
            end,
            confidence: 0.98,
        };
        let shifted = super::shifted_sections(
            vec![
                source("opening", 10.0, 100.0),
                source("ending", 1295.0, 1390.0),
            ],
            2.5,
            1400.0,
        );
        assert_eq!(shifted.len(), 2, "{shifted:?}");
        assert_eq!((shifted[0].start, shifted[0].end), (12.5, 102.5));
        assert_eq!((shifted[1].start, shifted[1].end), (1297.5, 1392.5));
        let clipped = super::shifted_sections(vec![source("opening", 10.0, 100.0)], -11.0, 1400.0);
        assert!(clipped.is_empty(), "negative start must be rejected");
        let beyond = super::shifted_sections(vec![source("ending", 1390.0, 1450.0)], 0.0, 1400.0);
        assert!(beyond.is_empty(), "end beyond the episode must be rejected");
    }

    #[test]
    fn unrelated_audio_does_not_produce_false_markers() {
        let first = pattern(900, 21, -0.8);
        let second = pattern(900, 87, -0.8);
        assert!(opening_sections(&first, &second).is_empty());
    }

    #[test]
    fn cancelled_analysis_stops_without_results() {
        let first = pattern(900, 21, -0.8);
        let second = first.clone();
        let cancel = CancellationToken::new();
        cancel.cancel();
        assert!(find_repeated_runs(&first, &second, &cancel).is_err());
    }
}
