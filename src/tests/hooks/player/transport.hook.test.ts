import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { usePlayerTransport } from "@/hooks/player/transport.hook";
import { playbackAtoms, resetPlayback } from "@/store/player.store";
import { mockInvoke } from "@/tests/mocks";
import type { PlayerTransportOpts } from "@/types/player/transport";

afterEach(() => resetPlayback());

function mount(live: boolean) {
  resetPlayback();
  playbackAtoms.hasFile.set(true);
  playbackAtoms.paused.set(true);
  playbackAtoms.path.set(live ? "https://radio.example/live" : "C:/episode.mkv");
  playbackAtoms.network.set(live);
  playbackAtoms.seekable.set(!live);
  playbackAtoms.playlistIndex.set(1);
  mockInvoke.mockResolvedValue(undefined);
  const options: PlayerTransportOpts = {
    setFinished: vi.fn(),
    setLoadingFile: vi.fn(),
    streamNext: { goNext: vi.fn(async () => {}) },
    streaming: false,
    onCycleTrack: vi.fn(),
    hwdecReloadRef: { current: null },
    transitionRef: { current: null },
    loadEpochRef: { current: 3 },
  };

  return { ...renderHook(() => usePlayerTransport(options)), options };
}

it("reopens paused live radio at the live edge instead of unpausing its old buffer", async () => {
  const { result, options } = mount(true);
  act(() => result.current.onPlayPause());
  await waitFor(() =>
    expect(mockInvoke).toHaveBeenCalledWith(
      "player_command",
      expect.objectContaining({ name: "playlist-play-index", args: [1] }),
    ),
  );
  expect(options.transitionRef.current).toEqual({ paused: false, epoch: 3 });
  expect(options.setLoadingFile).toHaveBeenCalledWith(true);
  expect(
    mockInvoke.mock.calls.some(
      ([name, args]) =>
        name === "player_set_property" && args?.name === "pause" && args?.value === false,
    ),
  ).toBe(false);
  act(() => result.current.onPlay());
  expect(
    mockInvoke.mock.calls.filter(
      ([name, args]) => name === "player_command" && args?.name === "playlist-play-index",
    ),
  ).toHaveLength(1);
});

it("keeps ordinary seekable media paused position when resumed", async () => {
  const { result } = mount(false);
  act(() => result.current.onPlay());
  await waitFor(() =>
    expect(mockInvoke).toHaveBeenCalledWith("player_set_property", { name: "pause", value: false }),
  );
  expect(mockInvoke.mock.calls.some(([name]) => name === "player_command")).toBe(false);
});

it("restores playback and clears loading if next episode fails", async () => {
  const { result, options } = mount(false);
  playbackAtoms.paused.set(false);
  mockInvoke.mockImplementation(async (command: string) => {
    if (command === "player_command") throw new Error("next failed");
  });
  act(() => result.current.onFileNext());
  await waitFor(() => expect(options.setLoadingFile).toHaveBeenLastCalledWith(false));
  expect(options.transitionRef.current).toBeNull();
  expect(playbackAtoms.paused.get()).toBe(false);
});
