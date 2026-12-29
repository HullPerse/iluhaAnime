export const ALWAYS_LURE_EXTENSIONS: ReadonlySet<string> = new Set([
  "lnk",
  "scr",
  "pif",
  "hta",
  "vbs",
  "vbe",
  "jse",
  "wsf",
  "reg",
  "cpl",
]);

export const DANGER_EXTENSIONS: ReadonlySet<string> = new Set([
  "exe",
  "com",
  "bat",
  "cmd",
  "ps1",
  "msi",
  "jar",
  "wsh",
  "msc",
  "inf",
  ...ALWAYS_LURE_EXTENSIONS,
]);

export const MEDIA_EXTENSIONS: ReadonlySet<string> = new Set([
  "mkv",
  "mp4",
  "avi",
  "mov",
  "webm",
  "m4v",
  "ts",
  "m2ts",
  "mpg",
  "mpeg",
  "wmv",
  "flv",
  "ogm",
]);

export const SIDECAR_EXTENSIONS: ReadonlySet<string> = new Set([
  "ass",
  "ssa",
  "srt",
  "sup",
  "idx",
  "sub",
  "vtt",
  "mka",
  "flac",
  "mp3",
  "opus",
  "aac",
  "ogg",
  "wav",
  "ttf",
  "otf",
]);

export const JUNK_EXTENSIONS: ReadonlySet<string> = new Set(["nfo", "sfv", "srr", "md5", "url"]);

export const SAMPLE_DIRECTORY_PATTERN = /(^|\/|\\)(samples?|screens?|screenshots?|proof)(\/|\\|$)/i;
export const SAMPLE_FILE_PATTERN = /(^|[._\s-])sample([._\s-]|$)/i;

export const PICKER_METADATA_CACHE_CAP = 32;
export const PICKER_METADATA_CACHE_TTL_MS = 30 * 60 * 1000;
export const MAGNET_CACHE_CAP = 128;
export const MAGNET_CACHE_TTL_MS = 30 * 60 * 1000;
