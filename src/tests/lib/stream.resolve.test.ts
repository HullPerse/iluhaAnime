import { afterEach, expect, it, vi } from "vite-plus/test";
import { streamApi } from "@/api/stream.api";
import { resolvePlayable } from "@/lib/player/stream.resolve.utils";

afterEach(() => vi.restoreAllMocks());

it("does not resolve an obsolete remembered variant in parallel with the selected one", async () => {
  vi.spyOn(streamApi, "prefsGet").mockResolvedValue({
    sourceId: "kickassanime",
    mediaId: "kickassanime:request-audit",
    variantId: "KickAssAnime:ja-JP:removed",
    subVariantId: "",
    activeKind: "voice",
    quality: "720p",
    audioLang: "",
    subLang: "",
    subEnabled: true,
  });
  vi.spyOn(streamApi, "players").mockResolvedValue([
    {
      id: "ja-JP:Yt-mp4",
      name: "Dub",
      player: "KickAssAnime",
      sourceUrl: "",
      separateStream: true,
    },
  ]);
  const sources = vi.spyOn(streamApi, "streamSources").mockResolvedValue([]);
  await resolvePlayable(
    "kickassanime",
    "kickassanime:request-audit",
    "kickassanime:request-audit|1",
    "audit-key",
    true,
    "720p",
  );
  expect(sources).toHaveBeenCalledTimes(1);
  expect(sources).toHaveBeenCalledWith(
    { episodeId: "kickassanime:request-audit|1", variantId: "KickAssAnime:ja-JP:Yt-mp4" },
    "kickassanime",
  );
});
