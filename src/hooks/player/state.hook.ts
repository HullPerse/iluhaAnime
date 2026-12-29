import { useRef, useState } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { usePlayerOverlayState } from "@/hooks/player/overlay.state.hook";
import { modernMenuEnabled } from "@/lib/player/player.chrome.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { playbackAtoms, playerAtoms } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";
import type { HwdecReload } from "@/types/player/resume";
import type { TransitionIntent } from "@/types/player/transition";
import type { WatchState } from "@/types/player/video.player";

export function usePlayerState() {
  const { t } = useI18n();

  const path = useCell(playbackAtoms.path);
  const network = useCell(playbackAtoms.network);
  const mediaTitle = useCell(playbackAtoms.mediaTitle);
  const icyTitle = useCell(playbackAtoms.icyTitle);
  const parseTitlesPlayer = useCell(settingsAtoms.parseTitlesPlayer);
  const hasFile = useCell(playbackAtoms.hasFile);
  const liveDuration = useCell(playbackAtoms.duration);
  const durationHint = useCell(playbackAtoms.durationHint);
  const duration = liveDuration > 0 ? liveDuration : durationHint;
  const paused = useCell(playbackAtoms.paused);
  const muted = useCell(playbackAtoms.muted);
  const speed = useCell(playbackAtoms.speed);
  const eofReached = useCell(playbackAtoms.eofReached);
  const playlistIndex = useCell(playbackAtoms.playlistIndex);
  const playlistCount = useCell(playbackAtoms.playlistCount);
  const tracks = useCell(playbackAtoms.tracks);
  const chapters = useCell(playbackAtoms.chapters);
  const seekTarget = useCell(playbackAtoms.seekTarget);
  const streamResume = useCell(playbackAtoms.streamResume);
  const pausedForCache = useCell(playbackAtoms.pausedForCache);
  const ready = useCell(playbackAtoms.ready);

  const eofMode = useCell(playerAtoms.eofMode);
  const hwdec = useCell(playerAtoms.hwdec);
  const seekMode = useCell(playerAtoms.seekMode);
  const volume = useCell(playerAtoms.volume);
  const autoHide = useCell(playerAtoms.autoHide);
  const alwaysOnTop = useCell(playerAtoms.alwaysOnTop);
  const profile = useCell(playerAtoms.profile);
  const settings = useCell(playerAtoms.settings);
  const playerType = useCell(settingsAtoms.playerType);
  const playerContextMenu = useCell(settingsAtoms.playerContextMenu);
  const showModernMenu = modernMenuEnabled(playerType, playerContextMenu);

  const {
    panel,
    setPanel,
    jumpOpen,
    setJumpOpen,
    diagnosticsOpen,
    playlistOpen,
    setPlaylistOpen,
    menuOpen,
    setMenuOpen,
    playlistFocus,
    setPlaylistFocus,
    closeOverlay,
    onToggleDiagnostics,
    onToggleCheatsheet,
    onTogglePlaylist,
    onOpenJump,
  } = usePlayerOverlayState();
  const [finished, setFinished] = useState<boolean>(false);
  const [hasShownFrame, setHasShownFrame] = useState<boolean>(false);
  const [streamTracksPending, setStreamTracksPend] = useState<boolean>(false);

  const resumeRef = useRef<number | undefined>(undefined);
  const initialWatchRef = useRef<WatchState | null | undefined>(undefined);
  const hwdecReloadRef = useRef<HwdecReload | null>(null);
  const transitionRef = useRef<TransitionIntent | null>(null);
  const loadEpochRef = useRef<number>(0);
  const frameReadyRef = useRef<boolean>(false);
  const fileReadyRef = useRef<boolean>(false);
  const [fileReady, setFileReady] = useState<boolean>(false);

  return {
    t,
    path,
    network,
    mediaTitle,
    icyTitle,
    parseTitlesPlayer,
    hasFile,
    duration,
    paused,
    muted,
    speed,
    eofReached,
    playlistIndex,
    playlistCount,
    tracks,
    chapters,
    seekTarget,
    streamResume,
    pausedForCache,
    ready,
    eofMode,
    hwdec,
    seekMode,
    volume,
    autoHide,
    alwaysOnTop,
    profile,
    settings,
    playerType,
    playerContextMenu,
    showModernMenu,
    panel,
    setPanel,
    jumpOpen,
    setJumpOpen,
    diagnosticsOpen,
    playlistOpen,
    setPlaylistOpen,
    menuOpen,
    setMenuOpen,
    playlistFocus,
    setPlaylistFocus,
    closeOverlay,
    onToggleDiagnostics,
    onToggleCheatsheet,
    onTogglePlaylist,
    onOpenJump,
    finished,
    setFinished,
    hasShownFrame,
    setHasShownFrame,
    streamTracksPending,
    setStreamTracksPend,
    resumeRef,
    initialWatchRef,
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
    frameReadyRef,
    fileReadyRef,
    fileReady,
    setFileReady,
  };
}
