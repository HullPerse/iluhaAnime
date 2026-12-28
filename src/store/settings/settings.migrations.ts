import * as z from "zod/mini";

import { listSortKeys } from "@/config/anilist/list.config";
import { SOURCE_INFOS } from "@/config/search/search.sources.config";
import {
  DEFAULT_SETTINGS,
  DEFAULT_WALLPAPER_SHADOW,
} from "@/config/settings/settings.defaults.config";
import { STREAM_QUALITIES } from "@/config/player/quality.config";
import { DITHER_PLACEHOLDER_ID } from "@/config/graphics/dither.config";
import { isRecord } from "@/lib/core/text/record.utils";
import type { MigrationTransform } from "@/types/core/migrate";
import { resolveWithDefaults, runTransforms } from "@/lib/core/persistence/migrate.utils";
import { attemptSync, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { toValidator } from "@/lib/core/persistence/schema.utils";
import { mangaPrefsSchema } from "@/schemas/manga.catalog.schema";
import type { SettingsData } from "@/types/store/settings";

const LIST_SORT_KEY_SET: ReadonlySet<string> = new Set(listSortKeys);

const SETTINGS_TRANSFORMS: MigrationTransform[] = [
  {
    migrate: (state) => {
      if (state.mangaReaderFrame === "bevel") state.mangaReaderFrame = "win95";
      const legacyMode = state.mangaReaderMode;

      if (legacyMode === "stripGaps") state.mangaReaderDisplay = "strip";
      else if (legacyMode === "strip" || legacyMode === "book") {
        state.mangaReaderDisplay = legacyMode;
      } else if (legacyMode === "rtl" || legacyMode === "ltr" || legacyMode === "vertical") {
        state.mangaReaderDisplay = "paged";
        state.mangaReaderDirection = legacyMode;
      }

      if (state.mangaReaderDisplay === "stripGaps") state.mangaReaderDisplay = "strip";
      delete state.mangaReaderMode;
      delete state.mangaReaderServer;
      delete state.mangaReaderWallpaperId;
      delete state.mangaReaderWallpaperFilters;
      delete state.mangaReaderWallpaperDither;
      delete state.mangaReaderWallpaperDitherStrength;
      delete state.mangaReaderWallpaperShadow;
    },
  },
  {
    from: 64,
    migrate: (state) => {
      if (state.mangaReaderTurn === "edges") state.mangaReaderTurn = "buttons";
    },
  },
  {
    from: 63,
    migrate: (state) => {
      state.dailyOpeningProxyUrl ??= state.dailyProxyUrl;
    },
  },
  {
    migrate: (state) => {
      const inlineOff = state.inlineAutocompleteEnabled === false;
      delete state.inlineAutocompleteEnabled;
      delete state.vaultTabEnabled;

      if (inlineOff) state.autocompleteMode = "off";
    },
  },
  {
    from: 10,
    migrate: (state) => {
      delete state.defaultTab;
      delete state.lastActiveTab;
      const [, error] = attemptSync(() => localStorage.removeItem("lastActiveTab"));

      if (error !== null) reportBackgroundError("settings.migrate.cleanup", error);
    },
  },
  {
    from: 11,
    migrate: (state) => {
      delete state.toastDuration;
    },
  },
  {
    from: 12,
    migrate: (state) => {
      delete state.searchDedupEnabled;
    },
  },
  {
    from: 15,
    migrate: (state) => {
      if (state.limits === undefined) {
        const download = state.dlLimit;
        const upload = state.ulLimit;
        state.limits = {
          download: typeof download === "number" ? download : null,
          upload: typeof upload === "number" ? upload : null,
        };
      }

      delete state.dlLimit;
      delete state.ulLimit;
    },
  },
  {
    from: 20,
    migrate: (state) => {
      const legacy = isRecord(state.wallpaperShadow) ? state.wallpaperShadow : null;
      const sides = { top: false, right: false, bottom: false, left: false };

      if (legacy) {
        if (legacy.side === "around") {
          sides.top = true;
          sides.right = true;
          sides.bottom = true;
          sides.left = true;
        } else {
          const side = legacy.side;

          const condition =
            side === "top" || side === "right" || side === "bottom" || side === "left";

          if (condition) {
            sides[side] = true;
          }
        }
      }

      if (state.searchShadow === undefined) {
        state.searchShadow = {
          sides,
          intensity: typeof legacy?.intensity === "number" ? legacy.intensity : 50,
          color: typeof legacy?.color === "string" ? legacy.color : "#000000",
          length: DEFAULT_WALLPAPER_SHADOW.length,
          softness: DEFAULT_WALLPAPER_SHADOW.softness,
        };
      }

      delete state.wallpaperShadow;
    },
  },
  {
    from: 25,
    migrate: (state) => {
      delete state.wallpaperParallax;
    },
  },
  {
    from: 36,
    migrate: (state) => {
      delete state.lobbyTabEnabled;
      delete state.chatImagePreviews;
    },
  },
  {
    from: 38,
    migrate: (state) => {
      if (state.parseTitlesPlayer === undefined) {
        state.parseTitlesPlayer = state.parseTitles === true;
      }

      if (state.parseTitlesTorrent === undefined) state.parseTitlesTorrent = false;

      if (state.parseTitlesSearch === undefined) state.parseTitlesSearch = false;
      delete state.parseTitles;
    },
  },
  {
    from: 39,
    migrate: (state) => {
      const schedule = state.themeSchedule;

      if (isRecord(schedule)) schedule.enabled = false;
    },
  },
  {
    from: 40,
    migrate: (state) => {
      if (state.selectedDitherId === DITHER_PLACEHOLDER_ID) state.selectedDitherId = null;
    },
  },
  {
    from: 41,
    migrate: (state) => {
      delete state.thumbPreviews;
      delete state.spriteBurstMpv;
      delete state.spriteFillPlayback;
      delete state.spriteNeighborCount;
    },
  },
  {
    from: 43,
    migrate: (state) => {
      const order: string[] = SOURCE_INFOS.map((info) => info.value);
      const rank = new Map(order.map((value, index): [string, number] => [value, index]));

      if (Array.isArray(state.visibleSources)) {
        const kept = state.visibleSources.filter(
          (value): value is string => typeof value === "string",
        );
        const keptSet = new Set(kept);
        state.visibleSources = [
          ...order.filter((value) => keptSet.has(value)),
          ...kept.filter((value) => !rank.has(value)),
        ];
      }

      if (state.defaultSearchSource === "erai-raws") state.defaultSearchSource = "rutracker";
    },
  },
  {
    from: 44,
    migrate: (state) => {
      const legacy = state.torrentCoversEnabled;
      delete state.torrentCoversEnabled;

      if (state.torrentCoverMode === undefined) {
        state.torrentCoverMode = legacy === true ? "full" : "off";
      }

      if (state.torrentCoverModeManual === undefined) {
        state.torrentCoverModeManual = legacy === true;
      }
    },
  },
  {
    from: 49,
    migrate: (state) => {
      if (state.playerType === undefined) {
        state.playerType = "default";
      }
    },
  },
  {
    from: 50,
    migrate: (state) => {
      if (state.playerContextMenu === undefined) {
        state.playerContextMenu = false;
      }
    },
  },
  {
    from: 51,
    migrate: (state) => {
      if (state.notificationPopups === undefined) {
        state.notificationPopups = state.notificationsEnabled === true ? "both" : "off";
      }

      delete state.notificationsEnabled;
    },
  },
  {
    from: 54,
    migrate: (state) => {
      delete state.notifyUpdateAvailable;
    },
  },
  {
    from: 55,
    migrate: (state) => {
      if (state.rememberLastTab === undefined) {
        state.rememberLastTab = true;
      }
    },
  },
  {
    from: 58,
    migrate: (state) => {
      if (state.streamDefaultQuality === undefined) {
        state.streamDefaultQuality = DEFAULT_SETTINGS.streamDefaultQuality;
      }
    },
  },
  {
    from: 59,
    migrate: (state) => {
      if (state.discordRpcEnabled === undefined) {
        state.discordRpcEnabled = false;
      }
    },
  },
  {
    from: 60,
    migrate: (state) => {
      const pageSize = state.pageSize;

      if (state.anilistPageSize === undefined) {
        state.anilistPageSize =
          typeof pageSize === "number" ? pageSize : DEFAULT_SETTINGS.anilistPageSize;
      }

      delete state.pageSize;
      const resultsPerPage = state.resultsPerPage;

      if (state.searchResultsPerPage === undefined) {
        state.searchResultsPerPage =
          typeof resultsPerPage === "number"
            ? resultsPerPage
            : DEFAULT_SETTINGS.searchResultsPerPage;
      }

      delete state.resultsPerPage;
    },
  },
  {
    from: 61,
    migrate: (state) => {
      delete state.tmdbApiKey;
      delete state.tmdbKeySet;
      delete state.tmdbPendingKey;
      delete state.tmdbProxyUrl;
    },
  },
  {
    from: 67,
    migrate: (state) => {
      delete state.gameTabUnlocked;
      delete state.gameVolume;
      if (isRecord(state.keybindOverrides)) {
        const overrides = { ...state.keybindOverrides };
        delete overrides["tab.game"];
        state.keybindOverrides = overrides;
      }

      if (Array.isArray(state.mainTabOrder)) {
        state.mainTabOrder = state.mainTabOrder.filter((tab: unknown) => tab !== "game");
      }
    },
  },
];

const isMangaLibDomain = (value: unknown) => value === "mangalib.me" || value === "mangalib.org";

const SETTINGS_VALIDATORS: Record<string, (value: unknown) => boolean> = {
  mangaLibRequestDomain: isMangaLibDomain,
  mangaLibBrowserDomain: isMangaLibDomain,
  mangaHiddenStatuses: (value) =>
    Array.isArray(value) &&
    value.every((id: unknown) => typeof id === "string" && id.startsWith("custom:")),
  mangaNotifyStatuses: (value) =>
    Array.isArray(value) &&
    value.length <= 64 &&
    value.every((id: unknown) => typeof id === "string" && id.length > 0 && id.length <= 160),
  searchType: toValidator(z.enum(["default", "modern"])),
  playerType: toValidator(z.enum(["default", "modern"])),
  progressStyle: toValidator(z.enum(["blocks", "solid"])),
  readerSettingsStyle: toValidator(z.enum(["standard", "modern"])),
  similarView: toValidator(z.enum(["rail", "list"])),
  animeDetailWidth: toValidator(z.enum(["default", "wide"])),
  screenshotFormat: toValidator(z.enum(["png", "jpeg"])),
  torrentCoverMode: toValidator(z.enum(["off", "pages", "full"])),
  notificationPopups: toValidator(z.enum(["off", "system", "inapp", "both"])),
  anilistDisplayMode: toValidator(z.enum(["scroll", "pagination"])),
  watcherDelay: toValidator(z.enum(["fast", "calm"])),
  streamDefaultQuality: toValidator(z.enum(STREAM_QUALITIES)),
  scanThreads: (value) =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 64,
  mangaReaderFrame: toValidator(
    z.enum(["none", "dark", "light", "shadow", "win95", "gold", "inset"]),
  ),
  mangaReaderPageRadius: toValidator(z.number().check(z.minimum(0), z.maximum(32))),
  mangaReaderDisplay: toValidator(z.enum(["paged", "strip", "book"])),
  mangaReaderDirection: toValidator(z.enum(["rtl", "ltr", "vertical"])),
  mangaReaderTurn: toValidator(z.enum(["edges", "buttons"])),
  mangaReaderBackground: toValidator(z.enum(["black", "charcoal", "white", "sepia", "custom"])),
  novelReader: toValidator(
    z.object({
      theme: z.enum(["light", "dark", "graphite", "sepia"]),
      background: z.enum(["black", "charcoal", "white", "sepia", "custom", "paper", "app", "page"]),
      backgroundCustom: z.optional(z.string().check(z.regex(/^#[0-9a-f]{6}$/i))),
      frame: z.optional(z.enum(["none", "dark", "light", "shadow", "win95", "gold", "inset"])),
      alignment: z.optional(z.enum(["left", "justify"])),
      paragraphGap: z.optional(z.number().check(z.minimum(0), z.maximum(32))),
      pageRadius: z.optional(z.number().check(z.minimum(0), z.maximum(32))),
      pageGap: z.optional(z.number().check(z.minimum(0), z.maximum(64))),
      imageBrightness: z.optional(z.number().check(z.minimum(20), z.maximum(150))),
      font: z.enum(["serif", "sans", "verdana", "arial", "times"]),
      weight: z.optional(z.union([z.literal(400), z.literal(500), z.literal(700)])),
      letterSpacing: z.optional(z.number().check(z.minimum(-0.5), z.maximum(2))),
      indent: z.optional(z.boolean()),
      hyphenate: z.optional(z.boolean()),
      showTitle: z.optional(z.boolean()),
      size: z.number().check(z.minimum(14), z.maximum(36)),
      lineHeight: z.number().check(z.minimum(1.3), z.maximum(2.2)),
      width: z.number().check(z.minimum(40), z.maximum(90)),
    }),
  ),
  mangaCatalogFiltersBySource: toValidator(mangaPrefsSchema),
  searchProxyUrls: toValidator(z.record(z.string(), z.string())),
  playerFolderHeights: toValidator(z.record(z.string(), z.number())),
  playerTorrentHeights: toValidator(z.record(z.string(), z.number())),
  keybindOverrides: toValidator(z.record(z.string(), z.union([z.string(), z.null()]))),
  anilistListSort: toValidator(
    z.object({
      key: z.string().check(z.refine((value) => LIST_SORT_KEY_SET.has(value))),
      dir: z.enum(["asc", "desc"]),
    }),
  ),
  limits: toValidator(
    z.object({
      download: z.union([z.number(), z.null()]),
      upload: z.union([z.number(), z.null()]),
    }),
  ),
  speedSchedule: toValidator(
    z.object({
      enabled: z.boolean(),
      dayStart: z.string(),
      nightStart: z.string(),
      dayDownload: z.union([z.number(), z.null()]),
      dayUpload: z.union([z.number(), z.null()]),
      nightDownload: z.union([z.number(), z.null()]),
      nightUpload: z.union([z.number(), z.null()]),
    }),
  ),
  listenPort: (value) =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 65535,
  httpApiPort: (value) =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 65535,
  peerConnectTimeout: (value) => typeof value === "number" && Number.isInteger(value) && value > 0,
  peerReadWriteTimeout: (value) =>
    typeof value === "number" && Number.isInteger(value) && value > 0,
  maxConcurrentDownloads: (value) =>
    typeof value === "number" && Number.isInteger(value) && value > 0,
  anilistPageSize: (value) => typeof value === "number" && Number.isInteger(value) && value > 0,
  searchResultsPerPage: (value) =>
    typeof value === "number" && Number.isInteger(value) && value > 0,
  defaultDownloadDir: (value) => value === null || typeof value === "string",
  screenshotDir: (value) => value === null || typeof value === "string",
  modalBackdropOpacity: (value) => typeof value === "number" && value >= 0 && value <= 100,
  windowTintOpacity: (value) =>
    value === null || (typeof value === "number" && value >= 0 && value <= 100),
  anilistPollIntervalMin: (value) =>
    typeof value === "number" && Number.isInteger(value) && value > 0,
  mangaAutoCorner: (value) =>
    value === "off" || value === "tl" || value === "tr" || value === "bl" || value === "br",
};

export function migrateSettingsData(persistedState: unknown, version: number): SettingsData {
  if (!isRecord(persistedState)) return { ...DEFAULT_SETTINGS, language: "ru" };
  const rest = { ...persistedState };
  delete rest.language;
  const transformed = runTransforms(rest, version, SETTINGS_TRANSFORMS);
  const resolved = resolveWithDefaults(transformed, { ...DEFAULT_SETTINGS }, SETTINGS_VALIDATORS);

  return {
    ...DEFAULT_SETTINGS,
    ...resolved,
    language: "ru",
  };
}
