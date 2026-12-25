//! On-demand comparison of the beginning and end of two local episodes.

use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::AppHandle;
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

use super::mkv_cues;

const BIN_SAMPLES: usize = 200;
const PRIMARY_WINDOW_SECONDS: f64 = 210.0;
const EXTENDED_OPENING_SECONDS: f64 = 330.0;
const EXTENDED_ENDING_SECONDS: f64 = 360.0;
const MIN_CORRELATION: f64 = 0.95;
static CACHE: OnceLock<Mutex<HashMap<String, Vec<DetectedSection>>>> = OnceLock::new();
static ACTIVE: OnceLock<Mutex<Option<(String, CancellationToken)>>> = OnceLock::new();

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedSection {
    pub kind: &'static str,
    pub start: f64,
    pub end: f64,
    pub confidence: f64,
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

async fn envelope(
    ffmpeg: &str,
    path: &str,
    from: f64,
    seconds: f64,
    cancel: CancellationToken,
) -> Result<Vec<f64>, String> {
    let _permit = tokio::select! {
        result = crate::video::FFMPEG_SEM.acquire() => result.map_err(|error| error.to_string())?,
        () = cancel.cancelled() => return Err("audio analysis cancelled".into()),
    };
    let output = tokio::select! {
      result = tokio::time::timeout(
        Duration::from_secs(60),
        Command::new(ffmpeg)
            .args(["-nostdin", "-v", "error", "-ss"])
            .arg(format!("{from:.3}"))
            .args(["-i", path, "-map", "0:a:0", "-vn", "-t"])
            .arg(format!("{seconds:.3}"))
            .args(["-ac", "1", "-ar", "2000", "-f", "s16le", "pipe:1"])
            .kill_on_drop(true)
            .output(),
      ) => result,
      () = cancel.cancelled() => return Err("audio analysis cancelled".into()),
    }
    .map_err(|_| "audio analysis timed out".to_string())?
    .map_err(|error| format!("audio analysis failed: {error}"))?;
    if !output.status.success() {
        return Err("video has no decodable first audio track".into());
    }
    let mut bins = Vec::with_capacity(output.stdout.len() / (BIN_SAMPLES * 2));
    for chunk in output.stdout.chunks_exact(BIN_SAMPLES * 2) {
        let energy: f64 = chunk
            .chunks_exact(2)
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

fn matching_window(first: &[f64], second: &[f64], bins: usize) -> Option<(usize, usize, f64)> {
    if first.len() < bins || second.len() < bins {
        return None;
    }
    let (a, aa) = prefix(first);
    let (b, bb) = prefix(second);
    let active_a = prefix(
        &first
            .iter()
            .map(|value| if *value > -4.2 { 1.0 } else { 0.0 })
            .collect::<Vec<_>>(),
    )
    .0;
    let active_b = prefix(
        &second
            .iter()
            .map(|value| if *value > -4.2 { 1.0 } else { 0.0 })
            .collect::<Vec<_>>(),
    )
    .0;
    let mut best = (0, 0, MIN_CORRELATION);
    let mut best_content = 0.0;
    let max_shift = first.len().min(second.len()).min(2_400) as isize;
    for shift in -max_shift..=max_shift {
        let i0 = 0.max(-shift) as usize;
        let j0 = 0.max(shift) as usize;
        let count = (first.len() - i0).min(second.len() - j0);
        if count < bins {
            continue;
        }
        let mut product = 0.0;
        for offset in 0..bins {
            product += first[i0 + offset] * second[j0 + offset];
        }
        for offset in 0..=count - bins {
            if offset > 0 {
                product -= first[i0 + offset - 1] * second[j0 + offset - 1];
                product += first[i0 + offset + bins - 1] * second[j0 + offset + bins - 1];
            }
            let i = i0 + offset;
            let j = j0 + offset;
            let n = bins as f64;
            let va = aa[i + bins] - aa[i] - (a[i + bins] - a[i]).powi(2) / n;
            let vb = bb[j + bins] - bb[j] - (b[j + bins] - b[j]).powi(2) / n;
            if va < bins as f64 / 30.0 || vb < bins as f64 / 30.0 {
                continue;
            }
            let cov = product - (a[i + bins] - a[i]) * (b[j + bins] - b[j]) / n;
            let score = cov / (va * vb).sqrt();
            let content = (active_a[i + bins] - active_a[i]).min(active_b[j + bins] - active_b[j]);
            if content < n * 0.7 {
                continue;
            }
            if score > best.2 + 0.00001
                || ((score - best.2).abs() <= 0.00001 && content > best_content)
            {
                best = (i, j, score);
                best_content = content;
            }
        }
    }
    (best.2 > MIN_CORRELATION).then_some(best)
}

fn quiet_boundary(first: &[f64], second: &[f64], i: usize, j: usize) -> Option<isize> {
    let mut best: Option<(isize, f64)> = None;
    for offset in -80..=80 {
        let (Some(ai), Some(bj)) = (i.checked_add_signed(offset), j.checked_add_signed(offset))
        else {
            continue;
        };
        let (Some(a), Some(b)) = (first.get(ai), second.get(bj)) else {
            continue;
        };
        if *a > -4.2 || *b > -4.2 {
            continue;
        }
        let score = (offset as f64).abs() + (*a + *b + 20.0).max(0.0) * 0.1;
        if best.is_none_or(|(_, current)| score < current) {
            best = Some((offset, score));
        }
    }
    best.map(|(offset, _)| offset)
}

async fn detect_window(
    ffmpeg: &str,
    first: &str,
    second: &str,
    duration_a: f64,
    duration_b: f64,
    ending: bool,
    window_seconds: f64,
    cancel: CancellationToken,
) -> Result<Option<DetectedSection>, String> {
    let from_a = if ending {
        (duration_a - window_seconds).max(0.0)
    } else {
        0.0
    };
    let from_b = if ending {
        (duration_b - window_seconds).max(0.0)
    } else {
        0.0
    };
    let (a, b) = tokio::try_join!(
        envelope(ffmpeg, first, from_a, window_seconds, cancel.clone()),
        envelope(ffmpeg, second, from_b, window_seconds, cancel.clone())
    )?;
    let candidate = matching_window(&a, &b, 900)
        .map(|(i, j, score)| (i, j, 900, score))
        .or_else(|| matching_window(&a, &b, 600).map(|(i, j, score)| (i, j, 600, score)));
    let Some((index, other_index, length, score)) = candidate else {
        return Ok(None);
    };
    let start_offset = quiet_boundary(&a, &b, index, other_index).unwrap_or(0);
    let end_offset = quiet_boundary(&a, &b, index + length, other_index + length).unwrap_or(0);
    let start = from_a + (index as isize + start_offset) as f64 / 10.0;
    let end =
        (from_a + (index as isize + length as isize + end_offset) as f64 / 10.0).min(duration_a);
    if !(50.0..=110.0).contains(&(end - start)) {
        return Ok(None);
    }
    if ending {
        if start < duration_a - 360.0 || end < duration_a - 330.0 {
            return Ok(None);
        }
    } else if start > 240.0 || end > 330.0 {
        return Ok(None);
    }
    Ok(Some(DetectedSection {
        kind: if ending { "ending" } else { "opening" },
        start,
        end,
        confidence: score,
    }))
}

#[tauri::command]
pub async fn detect_episode_sections(
    app: AppHandle,
    path: String,
    neighbor: String,
    request_id: String,
) -> Result<Vec<DetectedSection>, String> {
    let active = ACTIVE.get_or_init(|| Mutex::new(None));
    let cancel = CancellationToken::new();
    {
        let mut current = crate::sync_utils::lock_or_recover(active, "section detection task");
        if let Some((_, previous)) = current.take() {
            previous.cancel();
        }
        *current = Some((request_id.clone(), cancel.clone()));
    }
    let result = detect_episode_sections_in(&app, &path, &neighbor, cancel.clone()).await;
    let mut current = crate::sync_utils::lock_or_recover(active, "section detection task");
    if current.as_ref().is_some_and(|(id, _)| id == &request_id) {
        *current = None;
    }
    result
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

async fn detect_episode_sections_in(
    app: &AppHandle,
    path: &str,
    neighbor: &str,
    cancel: CancellationToken,
) -> Result<Vec<DetectedSection>, String> {
    local_file(&path)?;
    local_file(&neighbor)?;
    if path == neighbor {
        return Ok(Vec::new());
    }
    let key = cache_key(path, neighbor)?;
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(result) =
        crate::sync_utils::lock_or_recover(cache, "section detection cache").get(&key)
    {
        return Ok(result.clone());
    }
    let (duration_a, duration_b) = tokio::try_join!(
        crate::video::get_video_duration(app, path),
        crate::video::get_video_duration(app, neighbor)
    )?;
    if duration_a < 300.0 || duration_b < 300.0 {
        return Ok(Vec::new());
    }
    let mut sections = Vec::new();
    let ffmpeg = crate::video::ffmpeg_exe(app);
    let fast = try_cues(
        &ffmpeg,
        path,
        neighbor,
        duration_a,
        duration_b,
        cancel.clone(),
    )
    .await;
    let opening = fast
        .iter()
        .find(|section| section.kind == "opening")
        .cloned();
    let ending = fast
        .iter()
        .find(|section| section.kind == "ending")
        .cloned();
    let opening = match opening {
        Some(section) => Some(section),
        None => {
            detect_section(
                &ffmpeg,
                path,
                neighbor,
                duration_a,
                duration_b,
                false,
                cancel.clone(),
            )
            .await?
        }
    };
    if let Some(section) = opening {
        sections.push(section);
    }
    let ending = match ending {
        Some(section) => Some(section),
        None => {
            detect_section(
                &ffmpeg,
                path,
                neighbor,
                duration_a,
                duration_b,
                true,
                cancel.clone(),
            )
            .await?
        }
    };
    if let Some(section) = ending {
        if sections
            .iter()
            .all(|other| section.start >= other.end + 30.0)
        {
            sections.push(section);
        }
    }
    if cancel.is_cancelled() {
        return Err("audio analysis cancelled".into());
    }
    let mut entries = crate::sync_utils::lock_or_recover(cache, "section detection cache");
    if entries.len() >= 32 {
        entries.clear();
    }
    entries.insert(key, sections.clone());
    Ok(sections)
}

async fn try_cues(
    ffmpeg: &str,
    path: &str,
    neighbor: &str,
    duration_a: f64,
    duration_b: f64,
    cancel: CancellationToken,
) -> Vec<DetectedSection> {
    let first_path = path.to_owned();
    let second_path = neighbor.to_owned();
    let candidates = tokio::task::spawn_blocking(move || {
        let a = mkv_cues::read_cues(Path::new(&first_path), duration_a)?;
        let b = mkv_cues::read_cues(Path::new(&second_path), duration_b)?;
        Some((
            mkv_cues::candidate(&a, &b, false),
            mkv_cues::candidate(&a, &b, true),
        ))
    })
    .await
    .ok()
    .flatten();
    let Some((opening, ending)) = candidates else {
        return Vec::new();
    };
    let mut found = Vec::new();
    if let Some(cue) = opening.filter(|cue| {
        cue.score >= 0.72 && cue.margin >= 0.05 && cue.first <= 15.0 && cue.second <= 15.0
    }) {
        if let Ok(Some(score)) = verify_cue(ffmpeg, path, neighbor, cue, cancel.clone()).await {
            if let Ok(head) = envelope(ffmpeg, path, 0.0, 8.0, cancel.clone()).await {
                let quiet = head.iter().take_while(|value| **value <= -4.2).count();
                if (5..=40).contains(&quiet) {
                    let start = quiet as f64 / 10.0;
                    found.push(DetectedSection {
                        kind: "opening",
                        start,
                        end: start + 90.0,
                        confidence: score,
                    });
                }
            }
        }
    }
    if let Some(cue) = ending.filter(|cue| {
        cue.score >= 0.4
            && cue.margin >= 0.05
            && (cue.first - (duration_a - 90.0)).abs() <= 20.0
            && (cue.second - (duration_b - 90.0)).abs() <= 20.0
    }) {
        if let Ok(Some(score)) = verify_tail_end(
            ffmpeg,
            path,
            neighbor,
            duration_a,
            duration_b,
            cancel.clone(),
        )
        .await
        {
            found.push(DetectedSection {
                kind: "ending",
                start: duration_a - 90.0,
                end: duration_a,
                confidence: score,
            });
        } else if let Ok(Some(section)) = detect_window(
            ffmpeg,
            path,
            neighbor,
            duration_a,
            duration_b,
            true,
            110.0,
            cancel.clone(),
        )
        .await
        {
            if (section.start - cue.first).abs() <= 20.0 {
                found.push(section);
            }
        }
    }
    found
}

async fn verify_tail_end(
    ffmpeg: &str,
    path: &str,
    neighbor: &str,
    duration_a: f64,
    duration_b: f64,
    cancel: CancellationToken,
) -> Result<Option<f64>, String> {
    let (a, b) = tokio::try_join!(
        envelope(ffmpeg, path, duration_a - 14.0, 10.0, cancel.clone()),
        envelope(ffmpeg, neighbor, duration_b - 18.0, 18.0, cancel.clone())
    )?;
    Ok(matching_window(&a, &b, 100)
        .map(|(_, _, score)| score)
        .filter(|score| *score >= 0.98))
}

async fn verify_cue(
    ffmpeg: &str,
    path: &str,
    neighbor: &str,
    cue: mkv_cues::CueCandidate,
    cancel: CancellationToken,
) -> Result<Option<f64>, String> {
    let (a, b) = tokio::try_join!(
        envelope(ffmpeg, path, cue.first + 20.0, 15.0, cancel.clone()),
        envelope(
            ffmpeg,
            neighbor,
            (cue.second + 16.0).max(0.0),
            23.0,
            cancel.clone()
        )
    )?;
    Ok(matching_window(&a, &b, 150)
        .map(|(_, _, score)| score)
        .filter(|score| *score >= 0.98))
}

async fn detect_section(
    ffmpeg: &str,
    path: &str,
    neighbor: &str,
    duration_a: f64,
    duration_b: f64,
    ending: bool,
    cancel: CancellationToken,
) -> Result<Option<DetectedSection>, String> {
    let first = detect_window(
        ffmpeg,
        path,
        neighbor,
        duration_a,
        duration_b,
        ending,
        PRIMARY_WINDOW_SECONDS,
        cancel.clone(),
    )
    .await?;
    if first.is_some() {
        return Ok(first);
    }
    let extended = if ending {
        EXTENDED_ENDING_SECONDS
    } else {
        EXTENDED_OPENING_SECONDS
    };
    detect_window(
        ffmpeg, path, neighbor, duration_a, duration_b, ending, extended, cancel,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::{detect_section, matching_window, try_cues};
    use tokio_util::sync::CancellationToken;

    #[test]
    fn finds_shifted_non_silent_section() {
        let motif: Vec<f64> = (0..900)
            .map(|i| ((i * 43 % 113) as f64 / 35.0).sin())
            .collect();
        let mut a = vec![-8.0; 120];
        a.extend_from_slice(&motif);
        let mut b = vec![-8.0; 280];
        b.extend_from_slice(&motif);
        let (i, j, score) = matching_window(&a, &b, 900).expect("match");
        assert_eq!((i, j), (120, 280));
        assert!(score > 0.99);
    }

    #[tokio::test]
    #[ignore = "requires local media supplied through ILUHA_DETECT_PAIRS_JSON"]
    async fn local_media_smoke() {
        let pairs: Vec<[String; 2]> =
            serde_json::from_str(&std::env::var("ILUHA_DETECT_PAIRS_JSON").expect("media pairs"))
                .expect("JSON pairs");
        let duration = |path: &str| {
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
        };
        for [first, second] in pairs {
            let start = std::time::Instant::now();
            let (duration_a, duration_b) = (duration(&first), duration(&second));
            let opening = detect_section(
                "ffmpeg",
                &first,
                &second,
                duration_a,
                duration_b,
                false,
                CancellationToken::new(),
            )
            .await;
            let ending = detect_section(
                "ffmpeg",
                &first,
                &second,
                duration_a,
                duration_b,
                true,
                CancellationToken::new(),
            )
            .await;
            println!(
                "{} | OP {:?} | ED {:?} | {:?}",
                first,
                opening,
                ending,
                start.elapsed()
            );
        }
    }

    #[tokio::test]
    #[ignore = "requires local media supplied through ILUHA_DETECT_PAIRS_JSON"]
    async fn local_cues_smoke() {
        let pairs: Vec<[String; 2]> =
            serde_json::from_str(&std::env::var("ILUHA_DETECT_PAIRS_JSON").expect("media pairs"))
                .expect("JSON pairs");
        for [first, second] in pairs {
            let duration = |path: &str| {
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
                String::from_utf8(output.stdout)
                    .unwrap()
                    .trim()
                    .parse::<f64>()
                    .unwrap()
            };
            let start = std::time::Instant::now();
            let first_duration = duration(&first);
            let second_duration = duration(&second);
            let found = try_cues(
                "ffmpeg",
                &first,
                &second,
                first_duration,
                second_duration,
                CancellationToken::new(),
            )
            .await;
            println!("{} | cues {:?} | {:?}", first, found, start.elapsed());
        }
    }
}
