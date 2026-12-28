import {
  Captions,
  Frame,
  Gauge,
  Keyboard,
  ListMusic,
  ListVideo,
  Maximize,
  Mic,
  Monitor,
  Pause,
  Pin,
  Play,
  RefreshCw,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  StepBack,
  StepForward,
  Tv,
  Volume2,
} from "lucide-react";

import { createMatch } from "@hullperse/hp_utils/match";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import {
  PLAYER_CABINET_IDS,
  PLAYER_CABINETS,
  PLAYER_MODE_IDS,
  PLAYER_MODES,
} from "@/config/settings/modes.config";
import { PLAYER_SPEEDS } from "@/lib/core/player/speed.utils";
import { selectableTracks, trackLabel } from "@/lib/torrent/tracks.utils";
import { buildVariantId, isSubtitleVariant, variantOf } from "@/lib/player/stream.helpers.utils";
import { formatClock } from "@/lib/core/text/time.utils";
import type { TranslationKey } from "@/types/core/i18n";
import type {
  EndOfFileMode,
  MpvChapter,
  MpvTrack,
  PlayerViewMode,
} from "@/types/player/video.player";
import type {
  ModernMenuActions,
  ModernMenuSnapshot,
  ModernMenuStream,
} from "@/types/core/menu.modern";

const EOF_MODES: EndOfFileMode[] = ["none", "pause", "next", "repeat"];

const getEofLabel = createMatch<EndOfFileMode>().exhaustive({
  none: "player.media.eof.none",
  pause: "player.media.eof.pause",
  next: "player.media.eof.next",
  repeat: "player.media.eof.repeat",
});

const VIEW_MODES: PlayerViewMode[] = ["minimal", "compact", "normal"];

const getViewLabel = createMatch<PlayerViewMode>().exhaustive({
  minimal: "player.media.view.minimal",
  compact: "player.media.view.compact",
  normal: "player.media.view.normal",
});

const getViewHint = createMatch<PlayerViewMode>().exhaustive({
  minimal: "1",
  compact: "2",
  normal: "3",
});

function trackEntries(
  kind: "audio" | "sub",
  tracks: MpvTrack[],
  select: (id: number | "no") => void,
): ContextMenuEntry[] {
  const list = selectableTracks(tracks, kind);
  const offId = kind === "sub" ? "sub-off" : "audio-off";

  if (list.length === 0) {
    return [
      {
        kind: "item",
        id: offId,
        label: "player.media.controls.none",
        icon: Square,
        disabled: true,
        onSelect: () => {},
      },
    ];
  }

  const noneSelected = !list.some((track) => track.selected);
  const entries: ContextMenuEntry[] = [
    {
      kind: "item",
      id: offId,
      label: "player.media.controls.none",
      checked: noneSelected,
      onSelect: () => select("no"),
    },
    { kind: "separator", id: `${offId}-sep` },
  ];

  for (const track of list) {
    entries.push({
      kind: "item",
      id: `${offId}-${track.id}`,
      label: "player.media.menu.track",
      icon: kind === "audio" ? Volume2 : Captions,
      rawText: trackLabel(track),
      checked: track.selected === true,
      onSelect: () => select(track.id),
    });
  }

  return entries;
}

function chapterEntries(
  chapters: MpvChapter[],
  onSeekTo: (time: number) => void,
): ContextMenuEntry[] {
  if (chapters.length === 0) {
    return [
      {
        kind: "item",
        id: "chapter-empty",
        label: "player.media.menu.no.chapters",
        icon: ListVideo,
        disabled: true,
        onSelect: () => {},
      },
    ];
  }

  return chapters.map((chapter, index) => {
    const title = chapter.title.trim();

    return {
      kind: "item",
      id: `chapter-${index}`,
      label: "player.media.menu.chapter",
      icon: ListVideo,
      labelVars: { n: index + 1 },
      rawText: title ? `${title} - ${formatClock(chapter.time)}` : undefined,
      onSelect: () => onSeekTo(chapter.time),
    };
  });
}

function disabledEntry(id: string, label: TranslationKey): ContextMenuEntry {
  return {
    kind: "item",
    id,
    label,
    icon: Square,
    disabled: true,
    onSelect: () => {},
  };
}

function streamVariantEntries(
  kind: "voice" | "sub",
  menu: ModernMenuStream,
  actions: ModernMenuActions,
): ContextMenuEntry[] {
  const id = `stream-${kind}`;
  const list = menu.variants.filter((variant) => isSubtitleVariant(variant) === (kind === "sub"));

  if (menu.variantsLoading) {
    return [disabledEntry(`${id}-loading`, "player.stream.menu.loading")];
  }

  if (menu.variantsFailed) {
    return [
      disabledEntry(`${id}-failed`, "player.stream.voice.failed"),
      {
        kind: "item",
        id: `${id}-retry`,
        label: "player.stream.retry",
        icon: RefreshCw,
        onSelect: actions.onRetryVariants,
      },
    ];
  }

  if (list.length === 0) return [disabledEntry(`${id}-empty`, "player.media.tracks.empty")];
  const active = variantOf(list, menu.session.variantId);
  const activeId = active === null ? "" : buildVariantId(active);

  return list.map((variant) => {
    const variantId = buildVariantId(variant);

    return {
      kind: "item",
      id: `${id}:${variantId}`,
      label: "player.media.menu.track",
      icon: kind === "voice" ? Mic : Captions,
      rawText: variant.name,
      hint: variant.language || undefined,
      checked: variantId === activeId,
      onSelect: () => actions.onSelectVariant(variant),
    };
  });
}

function streamQualityEntries(
  menu: ModernMenuStream,
  actions: ModernMenuActions,
): ContextMenuEntry[] {
  const labels = menu.session.sources.map((source) => source.label);

  if (labels.length === 0) {
    return [disabledEntry("stream-quality-empty", "player.media.tracks.empty")];
  }

  return labels.map((label) => ({
    kind: "item",
    id: `stream-quality:${label}`,
    label: "player.stream.quality",
    icon: SlidersHorizontal,
    rawText: label,
    checked: label === menu.session.quality,
    onSelect: () => actions.onSelectQuality(label),
  }));
}

function streamEntries(menu: ModernMenuStream, actions: ModernMenuActions): ContextMenuEntry[] {
  const entries: ContextMenuEntry[] = [
    {
      kind: "submenu",
      id: "stream-voice",
      label: "player.stream.voice",
      icon: Mic,
      disabled: menu.switching,
      entries: streamVariantEntries("voice", menu, actions),
    },
    {
      kind: "submenu",
      id: "stream-subs",
      label: "player.media.tracks.subs.short",
      icon: Captions,
      disabled: menu.switching,
      entries: streamVariantEntries("sub", menu, actions),
    },
  ];

  entries.push(
    {
      kind: "submenu",
      id: "stream-quality",
      label: "player.stream.quality",
      icon: SlidersHorizontal,
      disabled: menu.switching,
      entries: streamQualityEntries(menu, actions),
    },
    { kind: "separator", id: "sep-stream" },
  );

  return entries;
}

function playbackSubmenu(
  snapshot: import("@/types/core/menu.modern").ModernMenuSnapshot,
  actions: import("@/types/core/menu.modern").ModernMenuActions,
  locked: boolean,
): ContextMenuEntry {
  return {
    kind: "submenu",
    id: "playback",
    label: "player.media.menu.playback",
    icon: snapshot.paused ? Play : Pause,
    disabled: locked,
    entries: [
      {
        kind: "item",
        id: "playback-toggle",
        label: snapshot.paused ? "player.media.menu.play" : "player.media.menu.pause",
        icon: snapshot.paused ? Play : Pause,
        hint: "Space",
        onSelect: actions.onPlayPause,
      },
      {
        kind: "item",
        id: "playback-frame-back",
        disabled: snapshot.live || !snapshot.tracks.some((track) => track.type === "video"),
        label: "player.media.key.frame.backward",
        icon: StepBack,
        hint: ",",
        onSelect: () => actions.onFrameStep(false),
      },
      {
        kind: "item",
        id: "playback-frame-forward",
        disabled: snapshot.live || !snapshot.tracks.some((track) => track.type === "video"),
        label: "player.media.key.frame.forward",
        icon: StepForward,
        hint: ".",
        onSelect: () => actions.onFrameStep(true),
      },
      { kind: "separator", id: "playback-sep" },
      {
        kind: "item",
        id: "playback-prev",
        label: "player.media.key.file.prev",
        icon: SkipBack,
        hint: "PageUp",
        onSelect: actions.onPrevFile,
      },
      {
        kind: "item",
        id: "playback-next",
        label: "player.media.key.file.next",
        icon: SkipForward,
        hint: "PageDown",
        onSelect: actions.onNextFile,
      },
    ],
  };
}

function viewMenuEntries(
  snapshot: import("@/types/core/menu.modern").ModernMenuSnapshot,
  actions: import("@/types/core/menu.modern").ModernMenuActions,
  locked: boolean,
): ContextMenuEntry[] {
  return [
    { kind: "separator", id: "sep-view" },
    {
      kind: "item",
      id: "toggle-playlist",
      label: "player.media.playlist.toggle",
      icon: ListMusic,
      hint: "L",
      checked: snapshot.playlistOpen,
      disabled: locked,
      onSelect: actions.onTogglePlaylist,
    },
    {
      kind: "item",
      id: "toggle-fullscreen",
      label: "player.media.panel.fullscreen",
      icon: Maximize,
      hint: "F",
      checked: snapshot.fullscreen,
      disabled: locked,
      onSelect: actions.onToggleFullscreen,
    },
    {
      kind: "submenu",
      id: "view-mode",
      label: "player.media.menu.view",
      icon: Monitor,
      entries: VIEW_MODES.map((mode) => ({
        kind: "item",
        id: `view-${mode}`,
        label: getViewLabel(mode),
        icon: Monitor,
        hint: getViewHint(mode),
        checked: snapshot.viewMode === mode,
        onSelect: () => actions.onViewMode(mode),
      })),
    },
    {
      kind: "submenu",
      id: "screen-mode",
      label: "player.media.settings.mode",
      icon: Tv,
      entries: PLAYER_MODE_IDS.map((mode) => ({
        kind: "item",
        id: `screen-mode-${mode}`,
        label: PLAYER_MODES[mode].labelKey,
        icon: Tv,
        checked: snapshot.playerMode === mode,
        onSelect: () => actions.onPlayerMode(mode),
      })),
    },
    {
      kind: "submenu",
      id: "screen-cabinet",
      label: "player.media.settings.cabinet",
      icon: Frame,
      entries: PLAYER_CABINET_IDS.map((cabinet) => ({
        kind: "item",
        id: `screen-cabinet-${cabinet}`,
        label: PLAYER_CABINETS[cabinet],
        icon: Frame,
        checked: snapshot.cabinet === cabinet,
        onSelect: () => actions.onCabinet(cabinet),
      })),
    },
    {
      kind: "item",
      id: "toggle-always-on-top",
      label: "player.media.key.always.on.top",
      icon: Pin,
      hint: "Ctrl+A",
      checked: snapshot.alwaysOnTop,
      onSelect: actions.onToggleAlwaysOnTop,
    },
  ];
}

export function buildModernPlayerMenu(
  snapshot: ModernMenuSnapshot,
  actions: ModernMenuActions,
): ContextMenuEntry[] {
  const { locked, trackChoices } = logicPart1({ snapshot, actions });

  return [
    playbackSubmenu(snapshot, actions, locked),
    ...trackChoices,
    {
      kind: "submenu",
      id: "chapters",
      label: "player.media.menu.chapters",
      icon: ListVideo,
      disabled: locked || snapshot.live,
      entries: chapterEntries(snapshot.chapters, actions.onSeekTo),
    },
    {
      kind: "submenu",
      id: "speed",
      label: "player.media.menu.speed",
      icon: Gauge,
      disabled: locked || snapshot.live,
      entries: PLAYER_SPEEDS.map((value) => ({
        kind: "item",
        id: `speed-${value}`,
        label: "player.media.menu.speed",
        icon: Gauge,
        rawText: `${value}x`,
        checked: snapshot.speed === value,
        onSelect: () => actions.onSpeed(value),
      })),
    },

    {
      kind: "submenu",
      id: "eof-mode",
      label: "player.media.controls.end.of.file",
      icon: Square,
      disabled: locked,
      entries: EOF_MODES.map((mode) => ({
        kind: "item",
        id: `eof-${mode}`,
        label: getEofLabel(mode),
        icon:
          mode === "next"
            ? SkipForward
            : mode === "repeat"
              ? RefreshCw
              : mode === "pause"
                ? Pause
                : Square,
        checked: snapshot.eofMode === mode,
        onSelect: () => actions.onEofMode(mode),
      })),
    },
    ...viewMenuEntries(snapshot, actions, locked),
    { kind: "separator", id: "sep-settings" },
    {
      kind: "item",
      id: "open-settings",
      label: "player.media.panel.settings",
      icon: Settings,
      onSelect: actions.onOpenSettings,
    },
    {
      kind: "item",
      id: "open-cheatsheet",
      label: "player.media.panel.cheatsheet",
      icon: Keyboard,
      hint: "?",
      onSelect: actions.onOpenCheatsheet,
    },
  ];
}

function logicPart1({
  snapshot,
  actions,
}: {
  snapshot: import("@/types/core/menu.modern").ModernMenuSnapshot;
  actions: import("@/types/core/menu.modern").ModernMenuActions;
}) {
  const locked = !snapshot.hasFile;
  const trackChoices: ContextMenuEntry[] =
    snapshot.stream === null
      ? [
          {
            kind: "submenu",
            id: "subtitles",
            label: "player.media.tracks.subtitles",
            icon: Captions,
            disabled: locked,
            entries: trackEntries("sub", snapshot.tracks, actions.onSelectSub),
          },
          {
            kind: "submenu",
            id: "audio",
            label: "player.media.tracks.audio",
            icon: Volume2,
            disabled: locked,
            entries: trackEntries("audio", snapshot.tracks, actions.onSelectAudio),
          },
        ]
      : streamEntries(snapshot.stream, actions);

  return { locked, trackChoices };
}
