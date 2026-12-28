import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useDiscordPresence } from "@/hooks/discord.presence.hook";
import { useReadingPresence } from "@/hooks/manga/reader/presence.hook";
import { settingsAtoms } from "@/store/settings.store";
import { presenceAtoms } from "@/store/presence.store";

const discordApiMock = vi.hoisted(() => ({
  set: vi.fn(async () => undefined),
  clear: vi.fn(async () => undefined),
  configure: vi.fn(async () => undefined),
}));

vi.mock("@/api/discord.api", () => ({
  discordApi: discordApiMock,
}));
vi.mock("@/hooks/anilist/user.data.hook", () => ({
  useUserAnilistData: vi.fn(() => ({ user: null })),
}));
vi.mock("@/hooks/i18n.hook", () => ({
  useI18n: () => ({
    t: (key: string, params?: { chapter?: string }) =>
      params?.chapter ? `${key} ${params.chapter}` : key,
  }),
}));

const reset = (): void => {
  act(() => {
    settingsAtoms.discordRpcEnabled.set(false);
    presenceAtoms.detail.set(null);
    presenceAtoms.reading.set(null);
    presenceAtoms.search.set(false);
  });
  discordApiMock.set.mockClear();
  discordApiMock.clear.mockClear();
  discordApiMock.configure.mockClear();
};

beforeEach(() => {
  reset();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  reset();
});

describe("useDiscordPresence", () => {
  it("publishes reading over details, keeps the clock across chapters and restores details on close", () => {
    vi.setSystemTime(100_000);
    settingsAtoms.discordRpcEnabled.set(true);
    presenceAtoms.detail.set({ id: 1, title: "Anime details" });
    renderHook(() => useDiscordPresence("manga"));
    const reader = renderHook(
      ({ chapter }: { chapter: string }) => useReadingPresence("Manga title", chapter),
      { initialProps: { chapter: "1" } },
    );
    act(() => vi.advanceTimersByTime(1000));
    expect(discordApiMock.set).toHaveBeenLastCalledWith("main", {
      details: "Manga title",
      state: "discord.manga.reading 1",
      startTimestamp: 100_000,
    });

    reader.rerender({ chapter: "2.5" });
    act(() => vi.advanceTimersByTime(1000));
    expect(discordApiMock.set).toHaveBeenLastCalledWith("main", {
      details: "Manga title",
      state: "discord.manga.reading 2.5",
      startTimestamp: 100_000,
    });
    reader.unmount();
    act(() => vi.advanceTimersByTime(1000));
    expect(discordApiMock.set).toHaveBeenLastCalledWith(
      "main",
      expect.objectContaining({ details: "Anime details" }),
    );
  });
  it("keeps the card off while the setting is disabled", () => {
    renderHook(() => useDiscordPresence("collection"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(discordApiMock.configure).toHaveBeenCalledWith(false);
    expect(discordApiMock.set).not.toHaveBeenCalled();
    expect(discordApiMock.clear).not.toHaveBeenCalled();
  });

  it("coalesces rapid chapter changes and cancels a pending chapter when disabled", () => {
    settingsAtoms.discordRpcEnabled.set(true);
    renderHook(() => useDiscordPresence("manga"));
    const reader = renderHook(
      ({ chapter }: { chapter: string }) => useReadingPresence("Manga title", chapter),
      { initialProps: { chapter: "1" } },
    );
    reader.rerender({ chapter: "2" });
    reader.rerender({ chapter: "3" });
    act(() => vi.advanceTimersByTime(1000));
    expect(discordApiMock.set).not.toHaveBeenCalledWith(
      "main",
      expect.objectContaining({ state: "discord.manga.reading 2" }),
    );
    expect(discordApiMock.set).toHaveBeenLastCalledWith(
      "main",
      expect.objectContaining({ state: "discord.manga.reading 3" }),
    );

    discordApiMock.set.mockClear();
    reader.rerender({ chapter: "4" });
    act(() => settingsAtoms.discordRpcEnabled.set(false));
    act(() => vi.advanceTimersByTime(1000));
    expect(discordApiMock.configure).toHaveBeenLastCalledWith(false);
    expect(discordApiMock.set).not.toHaveBeenCalled();
  });

  it("publishes the idle card once enabled", () => {
    settingsAtoms.discordRpcEnabled.set(true);
    renderHook(() => useDiscordPresence("collection"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(discordApiMock.set).toHaveBeenCalledWith("main", {
      details: "discord.idle.running",
    });
    expect(discordApiMock.clear).not.toHaveBeenCalled();
  });

  it("publishes the open AniList detail instead of idle", () => {
    settingsAtoms.discordRpcEnabled.set(true);
    presenceAtoms.detail.set({ id: 52991, title: "Sousou no Frieren" });
    renderHook(() => useDiscordPresence("collection"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(discordApiMock.set).toHaveBeenCalledWith("main", {
      details: "Sousou no Frieren",
      state: "discord.detail.state",
      buttons: [{ label: "discord.button.anilist", url: "https://anilist.co/anime/52991" }],
    });
  });

  it("falls back to idle when the detail closes", () => {
    settingsAtoms.discordRpcEnabled.set(true);
    presenceAtoms.detail.set({ id: 1, title: "Sousou no Frieren" });
    renderHook(() => useDiscordPresence("collection"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(discordApiMock.set).toHaveBeenLastCalledWith("main", {
      details: "Sousou no Frieren",
      state: "discord.detail.state",
      buttons: [{ label: "discord.button.anilist", url: "https://anilist.co/anime/1" }],
    });
    act(() => {
      presenceAtoms.detail.set(null);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(discordApiMock.set).toHaveBeenLastCalledWith("main", {
      details: "discord.idle.running",
    });
  });

  it("publishes the search card on the Search tab", () => {
    settingsAtoms.discordRpcEnabled.set(true);
    presenceAtoms.search.set(true);
    renderHook(() => useDiscordPresence("search"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(discordApiMock.set).toHaveBeenCalledWith("main", {
      details: "discord.search.details",
    });
  });
});
