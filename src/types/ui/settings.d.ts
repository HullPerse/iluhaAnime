import type { DEFAULT_SETTINGS } from "@/config/settings/settings.defaults.config";

import type { AniListSort, AniTitlePreference } from "@/types/anilist/anilist";
import type { Locale, TranslationKey } from "@/types/core/i18n";
import type { ScreenshotFormat } from "@/types/core/screenshot";
import type { DitherPresetId } from "@/types/graphics/dither";
import type { AutocompleteMode, SearchType, TagToleranceKey } from "@/types/search/search";
import type { StreamQuality } from "@/types/player/stream";
import type { FileOrder, SpeedLimits } from "@/types/torrent/torrent";
import type { MangaCatalogFilters } from "@/types/manga/catalog";
import type { MangaSource } from "@/types/manga/source";

export type SettingsTab =
  | "general"
  | "search"
  | "torrent"
  | "proxy"
  | "zapret"
  | "diagnostics"
  | "theme"
  | "notifications"
  | "keybinds"
  | "changelog";

type SettingsTabGroupId = "main" | "data" | "integrations" | "advanced";

export interface SettingsTabGroup {
  id: SettingsTabGroupId;
  titleKey: TranslationKey;
  tabs: SettingsTab[];
}

export type FFMPEGStatus = "checking" | "ok" | "missing" | "downloading";

type WindowEffect = "none" | "acrylic" | "mica" | "tabbed";

export interface SettingsStore {
  language: Locale;
  defaultDownloadDir: string | null;
  maxConcurrentDownloads: number;
  limits: SpeedLimits;
  speedSchedule: SpeedSchedule;
  themeSchedule: ThemeSchedule;
  notificationPopups: NotificationPopupMode;
  notifyOnComplete: boolean;
  notifyOnError: boolean;
  defaultSearchSource: string;
  visibleSources: string[];
  searchProxyUrls: Record<string, string>;
  webviewProxyEnabled: boolean;
  searchResultsPerPage: number;
  anilistPageSize: number;
  anilistMaxPages: number;
  searchHistoryMaxItems: number;
  autocompleteMode: AutocompleteMode;
  anilistSuggestionBoost: "off" | "subtle" | "strong";
  videoExtensions: string[];
  audioExtensions: string[];
  subtitleExtensions: string[];
  autoLoadSidecarTracks: boolean;
  sidecarScanSubfolders: boolean;
  playerPrewarmEnabled: boolean;
  showTrackFiles: "hide" | "torrent" | "folders";
  watcherDelay: WatcherDelay;
  scanThreads: number;
  streamDefaultQuality: StreamQuality;
  modalAnimation: boolean;
  enable3dBorders: boolean;
  buttonPressEffect: boolean;
  enableAnimations: boolean;
  cardEffects: "off" | "subtle" | "full";
  cardImageFill: boolean;
  scrollFade: boolean;
  modalBackdropOpacity: number;
  modalCloseOnOutsideClick: boolean;
  animateCounters: boolean;
  animateToasts: boolean;
  animateSections: boolean;
  animateModalContent: boolean;
  animateOsd: boolean;
  animateResultLists: boolean;
  animateTabSwitch: boolean;
  customScrollbar: boolean;
  customTitleBarEnabled: boolean;
  statusBarEnabled: boolean;
  fastLaunch: boolean;
  minimizeToTray: boolean;
  roundedWindowCorners: boolean;
  windowEffect: WindowEffect;
  windowTintOpacity: number | null;
  yorhaScanlinesEnabled: boolean;
  retroStyle: "classic" | "soft" | "high-contrast";
  uiDensity: "comfortable" | "compact";
  progressStyle: "blocks" | "solid";
  similarView: "rail" | "list";
  animeDetailWidth: "default" | "wide";
  readerSettingsStyle: "standard" | "modern";
  vimMode: boolean;
  keybindOverrides: Record<string, string | null>;
  collectionGroupHeaderStyle: "torrent" | "folder";
  savedFolderPaths: string[];
  playerFolderHeights: Record<string, number>;
  playerTorrentHeights: Record<string, number>;
  hiddenPlayerFolders: string[];
  hiddenPlayerTorrents: string[];
  httpApiPort: number;
  ipv4Only: boolean;
  peerConnectTimeout: number;
  peerReadWriteTimeout: number;
  listenPort: number;
  enableUpnp: boolean;
  dhtEnabled: boolean;
  pexEnabled: boolean;
  fileOrder: FileOrder;
  fastresumeEnabled: boolean;
  disablePersistence: boolean;
  discordRpcEnabled: boolean;
  parseTitlesPlayer: boolean;
  parseTitlesTorrent: boolean;
  parseTitlesSearch: boolean;
  torrentCoverMode: TorrentCoverMode;
  torrentCoverModeManual: boolean;
  anilistReleaseNotifications: boolean;
  notifyNewEpisodes: boolean;
  notifyStatusChanges: boolean;
  notifyMediaStatus: boolean;
  notifySubscribedReplies: boolean;
  notifyMediaMerge: boolean;
  notifySequel: boolean;
  notifyTorrentHealth: boolean;
  notifyUpscaleDone: boolean;
  notifyModelDownloads: boolean;
  notifyBackup: boolean;
  notifyScanErrors: boolean;
  anilistPollIntervalMin: number;
  anilistNotifyLists: string[] | null;
  anilistListSort: AniListSort;
  anilistGroupByStatus: boolean;
  anilistCollapsedLists: string[];
  anilistDisplayMode: "scroll" | "pagination";
  mainTabOrder: TabId[];
  collectionTabEnabled: boolean;
  anilistTabEnabled: boolean;
  searchTabEnabled: boolean;
  torrentTabEnabled: boolean;
  playerTabEnabled: boolean;
  streamTabEnabled: boolean;
  mangaTabEnabled: boolean;
  mangaSourceNsfw: Record<string, boolean>;
  mangaCatalogFiltersBySource: Partial<Record<MangaSource, MangaCatalogFilters>>;
  mangaSourceShowRx: Record<string, boolean>;
  mangaReaderDisplay: "paged" | "strip" | "book";
  mangaReaderDirection: "rtl" | "ltr" | "vertical";
  mangaReaderTurn: "edges" | "buttons";
  mangaReaderBackground: "black" | "charcoal" | "white" | "sepia" | "custom";
  mangaReaderBackgroundCustom: string;
  novelReader: {
    theme: "light" | "dark" | "graphite" | "sepia";
    background: SettingsDefaults["mangaReaderBackground"] | "paper" | "app" | "page";
    backgroundCustom?: string | undefined;
    frame?: SettingsDefaults["mangaReaderFrame"] | undefined;
    alignment?: "left" | "justify" | undefined;
    paragraphGap?: number | undefined;
    pageRadius?: number | undefined;
    pageGap?: number | undefined;
    imageBrightness?: number | undefined;
    font: "serif" | "sans" | "verdana" | "arial" | "times";
    weight?: 400 | 500 | 700 | undefined;
    letterSpacing?: number | undefined;
    indent?: boolean | undefined;
    hyphenate?: boolean | undefined;
    showTitle?: boolean | undefined;
    size: number;
    lineHeight: number;
    width: number;
  };
  mangaReaderFrame: "none" | "dark" | "light" | "shadow" | "win95" | "gold" | "inset";
  mangaReaderPageRadius: number;
  mangaReaderZoom: number;
  mangaReaderWidth: number;
  mangaReaderGap: number;
  mangaLoupeSize: number;
  mangaLoupeZoom: number;
  mangaLoupeHideCursor: boolean;
  mangaAutoSpeed: number;
  mangaAutoInterval: number;
  mangaAutoPause: number;
  mangaAutoNext: boolean;
  mangaAutoHold: boolean;
  mangaAutoCorner: MangaAutoCorner;
  mangaReaderAnimated: boolean;
  mangaBottomBarAlways: boolean;
  mangaBrightness: number;
  mangaPreload: number;
  mangaSplitWide: boolean;
  mangaAutoMarkRead: boolean;
  mangaLibraryView: "cards" | "list";
  mangaLastStatus: string;
  mangaHiddenStatuses: string[];
  mangaBackgroundRefresh: boolean;
  mangaNotifyStatuses: string[];
  mangaTranslation: Record<string, string>;
  mangaLibRequestDomain: MangaLibDomain;
  mangaLibBrowserDomain: MangaLibDomain;
  mangaProxyUrl: string;
  mangaSourceProxies: Record<string, string>;
  newsTabEnabled: boolean;
  rememberLastTab: boolean;
  anilistProxyUrl: string | null;
  newsProxyUrl: string | null;
  animelibProxyUrl: string | null;
  streamProxyUrls: Record<string, string>;
  cardsImageProxyUrl: string | null;
  dailyProxyUrl: string | null;
  dailyOpeningProxyUrl: string | null;
  anilistTitleLanguage: AniTitlePreference;
  anilistAdultContent: boolean;
  ffmpegSource: "essentials" | "github" | "github-mirror";
  searchSymSpellEnabled: boolean;
  searchIntentEnabled: boolean;
  searchMascotEnabled: boolean;
  tagTolerances: Record<TagToleranceKey, number>;
  searchType: SearchType;
  playerType: "default" | "modern";
  playerContextMenu: boolean;
  selectedDitherId: string | null;
  appFont: string | null;
  wallpaperFilters: WallpaperDispFilters;
  wallpaperShadow: WallpaperShadow;
  wallpaperScanlines: boolean;
  searchShadow: WallpaperShadow;
  screenshotDir: string | null;
  screenshotFormat: ScreenshotFormat;
  screenshotOpenFolder: boolean;
  patch: (partial: Partial<SettingsStore>) => void;
}

export interface WallpaperCanvasProps {
  src: string;
  alt: string;
  className?: string;
  filter?: string;
}

export interface WallpaperDispFilters {
  brightness: number;
  contrast: number;
  saturate: number;
  blur: number;
  opacity: number;
}

export interface WallpaperShadowSides {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export interface WallpaperShadow {
  sides: WallpaperShadowSides;
  intensity: number;
  color: string;
  length: number;
  softness: number;
}

export interface SessionConfigPayload {
  fastresume: boolean;
  ipv4Only: boolean;
  peerConnectTimeout: number;
  peerReadWriteTimeout: number;
  listenPort: number;
  enableUpnp: boolean;
  dhtEnabled: boolean;
  disablePersistence: boolean;
  fileOrder: FileOrder;
}

export type TabId =
  | "search"
  | "torrent"
  | "player"
  | "anilist"
  | "collection"
  | "settings"
  | "stream"
  | "manga"
  | "news";

export type TorrentCoverMode = "off" | "pages" | "full";

export type MangaAutoCorner = "off" | "tl" | "tr" | "bl" | "br";

export type NotificationPopupMode = "off" | "system" | "inapp" | "both";

export type WatcherDelay = "fast" | "calm";

interface SpeedSchedule {
  enabled: boolean;
  dayStart: string;
  nightStart: string;
  dayDownload: number | null;
  dayUpload: number | null;
  nightDownload: number | null;
  nightUpload: number | null;
}

export interface ThemeSchedule {
  enabled: boolean;
  dayStart: string;
  nightStart: string;
  dayTheme: string;
  nightTheme: string;
}

export type SettingsDefaults = Omit<
  SettingsStore,
  | "language"
  | "hidePlayerFolder"
  | "unhidePlayerFolder"
  | "hidePlayerTorrent"
  | "unhidePlayerTorrent"
  | "setPlayerFolderHeight"
  | "setPlayerTorrentHeight"
  | "patch"
>;

export type TabSettings = { mainTabOrder?: TabId[] } & Pick<
  SettingsStore,
  | "collectionTabEnabled"
  | "anilistTabEnabled"
  | "searchTabEnabled"
  | "torrentTabEnabled"
  | "playerTabEnabled"
  | "streamTabEnabled"
  | "mangaTabEnabled"
  | "newsTabEnabled"
>;

type ChangelogScope =
  | "upscale"
  | "player"
  | "torrents"
  | "collection"
  | "anilist"
  | "settings"
  | "app"
  | "search"
  | "game"
  | "streaming"
  | "manga";

export interface ChangelogEntry {
  key: TranslationKey;
  scope: ChangelogScope;
}

export type MangaLibDomain = "mangalib.me" | "mangalib.org";

export type ResettableSetting = keyof typeof DEFAULT_SETTINGS | "language";
