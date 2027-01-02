pub fn stream(stream: &super::state::StreamOpen) -> Result<(), String> {
    let url = reqwest::Url::parse(&stream.media_url).map_err(|_| "invalid stream URL")?;
    if !["https", "http"].contains(&url.scheme()) || url.host_str().is_none() {
        return Err("stream playback requires an HTTP or HTTPS media URL".into());
    }
    if stream.watch_key.is_empty() || stream.watch_key.len() > 480 {
        return Err("invalid stream watch key".into());
    }
    if stream.headers.len() > 64
        || stream
            .headers
            .iter()
            .map(|(name, value)| name.len() + value.len())
            .sum::<usize>()
            > 32 * 1024
    {
        return Err("stream headers are too large".into());
    }
    Ok(())
}
