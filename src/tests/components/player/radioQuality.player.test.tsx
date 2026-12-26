import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import RadioQuality from "@/routes/components/player/media/radioQuality.player";
import { playbackAtoms, resetPlayback } from "@/store/player.store";
import { mockInvoke } from "@/tests/mocks";

afterEach(() => resetPlayback());

it("switches bitrate through the existing queue action and rereads indices after a reorder", async () => {
  const entries = [320, 256, 128].map((rate, index) => ({
    index,
    filename: `https://pool.anison.fm/AniSonFM(${rate})`,
    title: "",
  }));
  playbackAtoms.network.set(true);
  playbackAtoms.seekable.set(false);
  playbackAtoms.path.set(entries[0].filename);
  playbackAtoms.playlistCount.set(3);
  playbackAtoms.playlistIndex.set(0);
  mockInvoke.mockImplementation(async (name: string) =>
    name === "player_playlist_entries" ? entries : undefined
  );
  const onPlayIndex = vi.fn(async () => {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RadioQuality onPlayIndex={onPlayIndex} />
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByRole("button", { name: "Качество: 320 кбит/с" }));
  mockInvoke.mockImplementation(async (name: string) =>
    name === "player_playlist_entries"
      ? entries.toReversed().map((entry, index) => ({ ...entry, index }))
      : undefined
  );
  fireEvent.click(screen.getByRole("option", { name: "128 кбит/с" }));
  await waitFor(() => expect(onPlayIndex).toHaveBeenCalledWith(0));
  client.clear();
});
