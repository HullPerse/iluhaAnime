use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreviewError {
    Io(String),
    Config(String),
    Mpv(String),
    D3d(String),
    Ffmpeg(String),
    Timeout(String),
    Cancelled,
    SourceChanged(String),
    Shutdown,
}

impl fmt::Display for PreviewError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(message) => write!(f, "I/O error: {message}"),
            Self::Config(message) => write!(f, "configuration error: {message}"),
            Self::Mpv(message) => write!(f, "libmpv error: {message}"),
            Self::D3d(message) => write!(f, "D3D11 error: {message}"),
            Self::Ffmpeg(message) => write!(f, "FFmpeg error: {message}"),
            Self::Timeout(message) => write!(f, "timeout: {message}"),
            Self::Cancelled => write!(f, "request was cancelled"),
            Self::SourceChanged(message) => write!(f, "media source changed: {message}"),
            Self::Shutdown => write!(f, "service is shut down"),
        }
    }
}

impl std::error::Error for PreviewError {}

impl From<std::io::Error> for PreviewError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.to_string())
    }
}

impl From<windows::core::Error> for PreviewError {
    fn from(error: windows::core::Error) -> Self {
        Self::D3d(error.to_string())
    }
}
