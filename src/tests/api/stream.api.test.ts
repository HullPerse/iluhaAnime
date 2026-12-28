import { describe, expect, it } from "vite-plus/test";

import { StreamApi } from "@/api/stream.api";
import { DEFAULT_STREAM_FILTERS } from "@/config/player/stream.filters.config";
import type { ApiTransport } from "@/types/core/transport";
import { getAnimelibProxyUrl, patchSettings, settingsAtoms } from "@/store/settings.store";

function fakeTransport(resolve: (command: string, args?: Record<string, unknown>) => unknown) {
  const calls: { command: string; args?: Record<string, unknown> }[] = [];
  const transport: ApiTransport = {
    call: async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push({ command, args });

      return resolve(command, args) as T;
    },
  };

  return { calls, transport };
}

const EMPTY_SEARCH = { items: [], page: 1 };

describe("StreamApi", () => {
  logicPart1();

  it("routes the KickAssAnime catalog to its own command", async () => {
    const { calls, transport } = fakeTransport(() => EMPTY_SEARCH);
    const api = new StreamApi({ transport });

    await api.search("frieren", 2, DEFAULT_STREAM_FILTERS, "kickassanime");

    expect(calls).toEqual([
      {
        command: "kickassanime_search",
        args: { input: { query: "frieren", page: 2, filters: DEFAULT_STREAM_FILTERS } },
      },
    ]);
  });

  it("dispatches every KickAssAnime catalog and playback command", async () => {
    const { calls, transport } = fakeTransport((command) =>
      command === "kickassanime_title"
        ? { anime: { id: "kickassanime:abc", title: "Frieren", slugUrl: "abc" }, episodes: [] }
        : [],
    );
    const api = new StreamApi({ transport });

    await api.title("abc", "kickassanime");
    await api.episodes("kickassanime:abc", "kickassanime");
    await api.players("kickassanime:abc|1", "kickassanime");
    await api.streamSources(
      { episodeId: "kickassanime:abc|1", variantId: "KickAssAnime:ja-JP:x" },
      "kickassanime",
    );

    expect(calls.map((call) => call.command)).toEqual([
      "kickassanime_title",
      "kickassanime_episodes",
      "kickassanime_players",
      "kickassanime_stream_sources",
    ]);
  });

  it("keeps the history of each source apart", async () => {
    const { transport } = fakeTransport(() => [
      { animeId: "11", episodeId: "1", slug: "11--a" },
      { animeId: "kickassanime:abc", episodeId: "kickassanime:abc|1", slug: "abc" },
    ]);
    const api = new StreamApi({ transport });

    await expect(api.historyRecent(50, "kickassanime")).resolves.toEqual([
      { animeId: "kickassanime:abc", episodeId: "kickassanime:abc|1", slug: "abc" },
    ]);
    await expect(api.historyRecent(50, "animelib")).resolves.toEqual([
      { animeId: "11", episodeId: "1", slug: "11--a" },
    ]);
  });

  it("asks for a title and its episodes in one command", async () => {
    const { calls, transport } = fakeTransport(() => ({
      anime: { id: "11", title: "Naruto", slugUrl: "11--naruto-anime" },
      episodes: [{ id: "1", number: 1, title: "Pilot" }],
    }));
    const api = new StreamApi({ transport, proxyUrl: () => null });

    const result = await api.title("11--naruto-anime");

    expect(calls).toEqual([
      { command: "anime_lib_title", args: { input: { slug: "11--naruto-anime" } } },
    ]);
    expect(result.anime).toMatchObject({ id: "11", title: "Naruto", genres: [] });
    expect(result.episodes).toEqual([{ id: "1", number: 1, title: "Pilot" }]);
  });

  it("uses a separate proxy for each streaming source", async () => {
    const { calls, transport } = fakeTransport(() => EMPTY_SEARCH);
    const api = new StreamApi({
      transport,
      proxyForSource: (source) =>
        source === "kickassanime" ? "socks5://127.0.0.1:10808" : "http://127.0.0.1:7890",
    });

    await api.search("frieren", 1, undefined, "kickassanime");
    await api.search("naruto", 1, undefined, "animelib");

    expect(calls[0]?.args?.proxyUrl).toBe("socks5://127.0.0.1:10808");
    expect(calls[1]?.args?.proxyUrl).toBe("http://127.0.0.1:7890");
  });

  it("tests the connection of the source it belongs to", async () => {
    const { calls, transport } = fakeTransport(() => "titles");
    const api = new StreamApi({ transport });

    await api.testConnection("kickassanime");
    await api.testConnection("animelib");

    expect(calls.map((call) => call.command)).toEqual([
      "kickassanime_test_connection",
      "animelib_test_connection",
    ]);
  });

  it("uses the proxy for the session check when saving a token", async () => {
    patchSettings({ animelibProxyUrl: "socks5h://127.0.0.1:10808" });
    const { calls, transport } = fakeTransport(() => null);
    const api = new StreamApi({
      transport,
      proxyUrl: () => settingsAtoms.animelibProxyUrl.get(),
    });

    await api.tokenSave("  token.value  ");

    expect(calls[0]).toEqual({
      command: "animelib_token_save",
      args: {
        token: "token.value",
        proxyUrl: "socks5h://127.0.0.1:10808",
      },
    });
  });
});

function logicPart1() {
  it("injects the configured proxy into catalog requests", async () => {
    patchSettings({ animelibProxyUrl: "socks5://127.0.0.1:10808" });
    const { calls, transport } = fakeTransport(() => EMPTY_SEARCH);
    const api = new StreamApi({
      transport,
      proxyUrl: () => settingsAtoms.animelibProxyUrl.get(),
    });

    await api.search("naruto", 2);

    expect(calls).toEqual([
      {
        command: "anime_lib_search",
        args: {
          input: { query: "naruto", page: 2 },
          proxyUrl: "socks5://127.0.0.1:10808",
        },
      },
    ]);
  });

  it("inherits the AniList proxy when the AnimeLib proxy is empty", async () => {
    patchSettings({
      animelibProxyUrl: null,
      anilistProxyUrl: "socks5h://127.0.0.1:10808",
    });
    const { calls, transport } = fakeTransport(() => EMPTY_SEARCH);
    const api = new StreamApi({ transport, proxyUrl: getAnimelibProxyUrl });

    await api.search("naruto");

    expect(calls[0]?.args).toEqual({
      input: { query: "naruto", page: 1 },
      proxyUrl: "socks5h://127.0.0.1:10808",
    });
  });

  it("sends no proxy keys for a direct connection", async () => {
    patchSettings({ animelibProxyUrl: null });
    const { calls, transport } = fakeTransport(() => EMPTY_SEARCH);
    const api = new StreamApi({
      transport,
      proxyUrl: () => settingsAtoms.animelibProxyUrl.get(),
    });

    await api.search("naruto");

    expect(calls[0]?.args).toEqual({ input: { query: "naruto", page: 1 } });
  });

  it("sends the proxy with the filter constants and playback sources", async () => {
    patchSettings({ animelibProxyUrl: "http://127.0.0.1:7890" });
    const { calls, transport } = fakeTransport((command) =>
      command === "anime_lib_constants"
        ? { types: [], statuses: [], ageRatings: [], genres: [] }
        : [],
    );
    const api = new StreamApi({
      transport,
      proxyUrl: () => settingsAtoms.animelibProxyUrl.get(),
    });

    await api.constants();
    await api.streamSources({ episodeId: "10", variantId: "Kodik:9" });

    expect(calls[0]).toMatchObject({
      command: "anime_lib_constants",
      args: {
        proxyUrl: "http://127.0.0.1:7890",
      },
    });
    expect(calls[1]).toMatchObject({
      command: "anime_lib_stream_sources",
      args: {
        input: { episodeId: "10", variantId: "Kodik:9" },
        proxyUrl: "http://127.0.0.1:7890",
      },
    });
  });

  it("accepts nullable audio titles and rejects malformed playback headers", async () => {
    const source = {
      variantId: "Kodik:9",
      quality: "720",
      label: "720p",
      url: "https://example.com/video.m3u8",
      type: "m3u8",
      headers: { Referer: "https://example.com" },
      subtitles: [],
      audioTracks: [{ id: "audio", language: "ru", title: null, default: true }],
    };
    const { transport } = fakeTransport(() => [source]);
    const valid = new StreamApi({ transport });
    const input = { episodeId: "10", variantId: source.variantId };
    await expect(valid.streamSources(input)).resolves.toEqual([source]);

    const invalid = fakeTransport(() => [{ ...source, headers: { Referer: 42 } }]);
    await expect(
      new StreamApi({ transport: invalid.transport }).streamSources(input),
    ).rejects.toThrow();
  });
}
