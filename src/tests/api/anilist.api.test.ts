import { beforeEach, describe, expect, it } from "vite-plus/test";

import { AnilistApi } from "@/api/anilist.api";
import type { ApiTransport } from "@/types/core/transport";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const SAVED_ENTRY = {
  id: 21,
  status: "CURRENT",
  progress: 3,
  repeat: null,
  customLists: [],
};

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

beforeEach(() => {
  patchSettings({ anilistProxyUrl: null });
});

describe("AnilistApi", () => {
  it("injects the configured proxy into every call", async () => {
    patchSettings({ anilistProxyUrl: "socks5://127.0.0.1:10808" });
    const { calls, transport } = fakeTransport(() => []);
    const api = new AnilistApi({
      transport,
      proxyUrl: () => settingsAtoms.anilistProxyUrl.get(),
    });

    await api.getLists(7);

    expect(calls).toEqual([
      {
        command: "get_anilist_lists",
        args: {
          userId: 7,
          minimal: false,
          proxyUrl: "socks5://127.0.0.1:10808",
        },
      },
    ]);
  });

  it("rejects a malformed AniList list response", async () => {
    const { transport } = fakeTransport(() => [{ name: "Watching" }]);
    const api = new AnilistApi({ transport });

    await expect(api.getLists(7)).rejects.toThrow();
  });

  it("sends the backend's camelCase id when saving an entry", async () => {
    const { calls, transport } = fakeTransport(() => SAVED_ENTRY);
    const api = new AnilistApi({ transport });

    await api.saveEntry({ mediaId: 21, status: "CURRENT", progress: 3, score: null, notes: null });

    expect(calls[0]).toMatchObject({
      command: "save_anilist_entry",
      args: { mediaId: 21, status: "CURRENT", progress: 3 },
    });
  });

  it("drops null numeric fields that AniList rejects", async () => {
    const { calls, transport } = fakeTransport(() => SAVED_ENTRY);
    const api = new AnilistApi({ transport });

    await api.saveEntry({
      mediaId: 21,
      status: "PLANNING",
      progress: null,
      score: null,
      notes: null,
      repeat: null,
      customLists: [],
    });

    const args = calls[0]?.args ?? {};
    expect(args).toMatchObject({
      mediaId: 21,
      status: "PLANNING",
      notes: null,
      customLists: [],
    });
    expect(args).not.toHaveProperty("progress");
    expect(args).not.toHaveProperty("score");
    expect(args).not.toHaveProperty("repeat");
  });

  it("sends every field of a new entry, including explicit zeroes", async () => {
    const { calls, transport } = fakeTransport(() => SAVED_ENTRY);
    const api = new AnilistApi({ transport });

    await api.saveEntry({
      mediaId: 21,
      status: "PLANNING",
      progress: 0,
      score: 0,
      notes: "",
      repeat: 0,
      private: false,
      hiddenFromStatusLists: false,
      startedAt: "2023-05-02",
      completedAt: "2024-03-09",
      customLists: [],
    });

    expect(calls[0]).toEqual({
      command: "save_anilist_entry",
      args: {
        mediaId: 21,
        status: "PLANNING",
        progress: 0,
        score: 0,
        notes: "",
        repeat: 0,
        private: false,
        hiddenFromStatusLists: false,
        startedAt: "2023-05-02",
        completedAt: "2024-03-09",
        customLists: [],
      },
    });
  });

  logicPart1();

  it("rejects a malformed site-notification response", async () => {
    const { transport } = fakeTransport(() => [{}]);
    const api = new AnilistApi({ transport });

    await expect(api.getSiteNotifications()).rejects.toThrow(/id/);
  });
});

function logicPart1() {
  it("forwards repeat, privacy flags and dates when saving an entry", async () => {
    const { calls, transport } = fakeTransport(() => SAVED_ENTRY);
    const api = new AnilistApi({ transport });

    await api.saveEntry({
      mediaId: 21,
      status: "COMPLETED",
      progress: 24,
      score: 9,
      notes: null,
      repeat: 2,
      private: true,
      hiddenFromStatusLists: false,
      startedAt: "2023-05-02",
      completedAt: "2024-03-09",
    });

    expect(calls[0]).toMatchObject({
      command: "save_anilist_entry",
      args: {
        mediaId: 21,
        repeat: 2,
        private: true,
        hiddenFromStatusLists: false,
        startedAt: "2023-05-02",
        completedAt: "2024-03-09",
      },
    });
  });

  it("sends camelCase ids when deleting an entry", async () => {
    const { calls, transport } = fakeTransport(() => true);
    const api = new AnilistApi({ transport });

    await api.deleteEntry(21, 7);

    expect(calls[0]).toMatchObject({
      command: "delete_anilist_entry",
      args: { mediaId: 21, userId: 7 },
    });
  });

  it("asks for a following page with user and pagination", async () => {
    const { calls, transport } = fakeTransport(() => ({
      users: [],
      has_next_page: false,
    }));
    const api = new AnilistApi({ transport });

    await api.getFollowing(7, 2, 25);

    expect(calls[0]).toMatchObject({
      command: "get_anilist_following",
      args: { userId: 7, page: 2, perPage: 25 },
    });
  });

  it("trims the login token", async () => {
    const { calls, transport } = fakeTransport(() => ({ id: 1, name: "u" }));
    const api = new AnilistApi({ transport });

    await api.login("  abc  ");

    expect(calls[0]).toMatchObject({ command: "anilist_login" });
    expect(calls[0]?.args).toMatchObject({ token: "abc" });
  });

  it("fetches the full detail bundle in one call", async () => {
    const { calls, transport } = fakeTransport(() => ({
      media: { id: 21, title: "Episode" },
      characters: [],
      staff: [],
      recommendations: [],
    }));
    const api = new AnilistApi({ transport });

    await api.getAnimeFull(21);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ command: "get_anime_full", args: { id: 21 } });
  });

  it("fetches only the trailer in one call", async () => {
    const { calls, transport } = fakeTransport(() => "youtube-id");
    const api = new AnilistApi({ transport });

    await api.getAnimeTrailer(21);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ command: "get_anime_trailer", args: { id: 21 } });
  });

  it("rejects a malformed detail bundle", async () => {
    const { transport } = fakeTransport(() => ({ media: { id: 21, title: "Episode" } }));
    const api = new AnilistApi({ transport });

    await expect(api.getAnimeFull(21)).rejects.toThrow(/characters/);
  });

  it("rejects a malformed saved-entry response", async () => {
    const { transport } = fakeTransport(() => ({}));
    const api = new AnilistApi({ transport });

    await expect(
      api.saveEntry({ mediaId: 21, status: "CURRENT", progress: 3, score: null, notes: null }),
    ).rejects.toThrow(/id/);
  });

  it("rejects a malformed activity response", async () => {
    const { transport } = fakeTransport(() => [{}]);
    const api = new AnilistApi({ transport });

    await expect(api.getActivity([7])).rejects.toThrow(/id/);
  });
}
