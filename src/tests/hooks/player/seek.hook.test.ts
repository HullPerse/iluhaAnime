import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockInvoke } from "@/tests/mocks";

vi.mock("@tauri-apps/api/core", () => ({ invoke: mockInvoke }));

import { useSeekHandlers } from "@/hooks/player/seek.hook";
import {
  patchPlayerSettings,
  playbackAtoms,
  resetPlayback,
  setSeekMode,
} from "@/store/player.store";

const chapters = [
  { time: 0, title: "Opening" },
  { time: 255, title: "Chapter one" },
  { time: 310, title: "Chapter two" },
];

const openPlayer = () => {
  const onFileNext = vi.fn();
  const { result } = renderHook(() =>
    useSeekHandlers({ hasPrev: false, hasNext: true, onFilePrev: vi.fn(), onFileNext })
  );

  return { seek: result.current, onFileNext };
};

const requestedSeeks = () =>
  mockInvoke.mock.calls
    .filter(([command, payload]) => command === "player_command" && payload?.name === "seek")
    .map(([, payload]) => payload.args);

beforeEach(() => {
  resetPlayback();
  patchPlayerSettings({ chapterOffset: -2 });
  setSeekMode("exact");
  playbackAtoms.path.set("episode.mkv");
  playbackAtoms.chapters.set(chapters);
  playbackAtoms.duration.set(400);
  playbackAtoms.timePos.set(240);
  mockInvoke.mockReset();
  mockInvoke.mockResolvedValue(undefined);
});

afterEach(() => {
  patchPlayerSettings({ chapterOffset: 0 });
  resetPlayback();
});

describe("chapter offset", () => {
  it("advances from an early landing to the following chapter after the seek settles", () => {
    const { seek } = openPlayer();
    seek.onMediaJump(1, false);
    playbackAtoms.timePos.set(252.96);
    playbackAtoms.seekTarget.set(null);
    seek.onChapterJump(1);

    expect(requestedSeeks()).toEqual([
      [253, "absolute+exact"],
      [308, "absolute+exact"],
    ]);
  });

  it("clamps chapter targets to the loaded file and leaves ordinary seeks exact", () => {
    const { seek } = openPlayer();
    seek.onSeekChapter(0);
    patchPlayerSettings({ chapterOffset: 2 });
    seek.onSeekChapter(255);
    patchPlayerSettings({ chapterOffset: 10 });
    seek.onSeekChapter(398);
    seek.onCommitSeek(254);

    expect(requestedSeeks()).toEqual([
      [0, "absolute+exact"],
      [257, "absolute+exact"],
      [400, "absolute+exact"],
      [254, "absolute+exact"],
    ]);
  });

  it("uses the offset for an opening skip and keeps a forced file jump separate", () => {
    const { seek, onFileNext } = openPlayer();
    seek.onSkipShortcut();
    seek.onMediaJump(1, true);

    expect(requestedSeeks()).toEqual([[253, "absolute+exact"]]);
    expect(onFileNext).toHaveBeenCalledOnce();
  });
});
