import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import ModernControls from "@/routes/components/player/modern/controls.modern";
import { playbackAtoms } from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";
import type { MpvTrack } from "@/types/player/videoPlayer";

const subTrack = (id: number): MpvTrack => {
  return { id, type: "sub", lang: "rus", codec: "srt", selected: id === 1 };
};

const props = (overrides: Record<string, unknown> = {}) => {
  return {
    paused: true,
    duration: 1421,
    chapters: [],
    tracks: [],
    hasPrev: false,
    hasNext: true,
    immersive: false,
    autoHide: true,
    volume: 0.5,
    muted: false,
    playlistOpen: false,
    seekTarget: null,
    onPlay: vi.fn(),
    onPause: vi.fn(),
    onSeekTo: vi.fn(),
    onScrub: vi.fn(),
    onCommitSeek: vi.fn(),
    onMediaJump: vi.fn(),
    onFrameStep: vi.fn(),
    onCycleSub: vi.fn(),
    onVolume: vi.fn(),
    onMute: vi.fn(),
    onToggleAutoHide: vi.fn(),
    onTogglePlaylist: vi.fn(),
    stream: {
      session: null,
      variants: [],
      variantsLoading: false,
      variantsFailed: false,
      switching: false,
      switchQuality: vi.fn(async () => false),
      switchVariant: vi.fn(async () => false),
      reloadVariants: vi.fn(),
    },
    ...overrides,
  };
};

beforeEach(() => {
  patchSettings({ language: "ru" });
  playbackAtoms.timePos.set(754);
  playbackAtoms.network.set(undefined);
  playbackAtoms.seekable.set(undefined);
});

afterEach(() => {
  cleanup();
  playbackAtoms.network.set(undefined);
  playbackAtoms.seekable.set(undefined);
});

describe("ModernControls", () => {
  it("disables live seeking and frame stepping while keeping the channel queue available", () => {
    playbackAtoms.network.set(true);
    playbackAtoms.seekable.set(false);
    const owned = props({ tracks: [{ id: 1, type: "audio" }] });
    render(<ModernControls {...owned} />);

    for (const name of [
      "Назад на 5 секунд",
      "Вперёд на 5 секунд",
      "Предыдущий кадр",
      "Следующий кадр",
    ]) {
      const button = screen.getByRole<HTMLButtonElement>("button", { name });
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
    }

    expect(owned.onSeekTo).not.toHaveBeenCalled();
    expect(owned.onFrameStep).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Плейлист" }));
    expect(owned.onTogglePlaylist).toHaveBeenCalledOnce();
  });
  it("shows the current time against the total", () => {
    const { container } = render(<ModernControls {...props()} />);
    expect(container.textContent).toContain("12:34 / 23:41");
  });

  it("fires play and file navigation", () => {
    const owned = props();
    render(<ModernControls {...owned} />);
    const transport = screen.getAllByRole("button", { name: "Воспроизведение / пауза" });
    const play = transport.find((button) => !(button as HTMLButtonElement).disabled);

    if (!play) throw new Error("enabled play button not found");
    fireEvent.click(play);
    expect(owned.onPlay).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Следующая глава/ }));
    expect(owned.onMediaJump).toHaveBeenCalledWith(1, false);
  });

  it("disables the subtitle cycle without sub tracks and fires it with tracks", () => {
    const empty = render(<ModernControls {...props()} />);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Субтитры" }).disabled).toBe(true);
    empty.unmount();
    const owned = props({ tracks: [subTrack(1)] });
    render(<ModernControls {...owned} />);
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Субтитры" });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(owned.onCycleSub).toHaveBeenCalledTimes(1);
  });

  it("steps frames and toggles the playlist", () => {
    const owned = props({ tracks: [{ id: 1, type: "video" }] });
    const { container } = render(<ModernControls {...owned} />);
    const buttons = screen.getAllByRole("button");
    const frameBack = buttons.find((button) =>
      button.getAttribute("aria-label")?.includes("Предыдущий кадр")
    );

    if (!frameBack) throw new Error("frame back button not found");
    fireEvent.click(frameBack);
    expect(owned.onFrameStep).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Плейлист" }));
    expect(owned.onTogglePlaylist).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("12:34 / 23:41");
  });
});
