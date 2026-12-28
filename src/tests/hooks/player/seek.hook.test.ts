import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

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
    useSeekHandlers({ hasPrev: false, hasNext: true, onFilePrev: vi.fn(), onFileNext }),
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
  it("blocks live seeking from shortcuts and keeps channel navigation", async () => {
    playbackAtoms.network.set(true);
    playbackAtoms.seekable.set(false);
    const { seek, onFileNext } = openPlayer();
    seek.onSeekTo(50);
    seek.onSeekBy(10);
    seek.onCommitSeek(20);
    seek.onScrub(30);
    seek.onSeekPercent(5);
    seek.onMediaJump(1, false);
    await Promise.resolve();
    expect(requestedSeeks()).toEqual([]);
    expect(onFileNext).toHaveBeenCalledOnce();
  });
  it("advances from an early landing to the following chapter after the seek settles", async () => {
    const { seek } = openPlayer();
    seek.onMediaJump(1, false);
    playbackAtoms.timePos.set(252.96);
    playbackAtoms.seekTarget.set(null);
    seek.onChapterJump(1);

    await waitFor(() =>
      expect(requestedSeeks()).toEqual([
        [253, "absolute+exact"],
        [308, "absolute+exact"],
      ]),
    );
  });

  it("clamps chapter targets to the loaded file and leaves ordinary seeks exact", async () => {
    const { seek } = openPlayer();
    seek.onSeekChapter(0);
    patchPlayerSettings({ chapterOffset: 2 });
    seek.onSeekChapter(255);
    await waitFor(() => expect(requestedSeeks()).toHaveLength(2));
    patchPlayerSettings({ chapterOffset: 10 });
    seek.onSeekChapter(398);
    await waitFor(() => expect(requestedSeeks()).toHaveLength(3));
    seek.onCommitSeek(254);

    await waitFor(() =>
      expect(requestedSeeks()).toEqual([
        [0, "absolute+exact"],
        [257, "absolute+exact"],
        [400, "absolute+exact"],
        [254, "absolute+exact"],
      ]),
    );
  });

  it("uses the offset for an opening skip and keeps a forced file jump separate", () => {
    const { seek, onFileNext } = openPlayer();
    seek.onSkipShortcut();
    seek.onMediaJump(1, true);

    expect(requestedSeeks()).toEqual([[253, "absolute+exact"]]);
    expect(onFileNext).toHaveBeenCalledOnce();
  });
});

it("keeps one scrub in flight and sends only the latest target after it", async () => {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  mockInvoke.mockReturnValueOnce(promise);
  const { seek } = openPlayer();
  seek.onScrub(250);
  seek.onScrub(260);
  seek.onCommitSeek(280);
  seek.onSeekBy(5);
  seek.onSeekBy(5);
  expect(requestedSeeks()).toEqual([[250, "absolute+keyframes"]]);
  expect(playbackAtoms.seekTarget.get()).toBe(290);
  resolve(undefined);
  await waitFor(() =>
    expect(requestedSeeks()).toEqual([
      [250, "absolute+keyframes"],
      [290, "absolute+exact"],
    ]),
  );
});
