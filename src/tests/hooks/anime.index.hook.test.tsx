import { mockConvertFileSrc, mockInvoke as invokeMock } from "@/tests/mocks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { anilistApi } from "@/api/anilist.api";
import { useEnsureAnimeIndex } from "@/hooks/search/anime.index.hook";
import { suggestSpelling } from "@/lib/core/anilist/suggestions.utils";
import { searchAtoms } from "@/store/search.store";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  convertFileSrc: mockConvertFileSrc,
}));

let client: QueryClient;

const wrapper = ({ children }: { children: ReactNode }) => {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

const listsFixture = [
  {
    entries: [
      {
        list_status: "CURRENT",
        media: {
          id: 21,
          season: null,
          season_year: 2023,
          title: "Frieren: Beyond Journey's End",
          titles: ["Frieren: Beyond Journey's End", "Sousou no Frieren"],
        },
        score: 0,
      },
    ],
    name: "Watching",
  },
] as never;

const upsertedIds = (): string[] => {
  return invokeMock.mock.calls
    .filter(([command]) => command === "upsert_unified_index")
    .flatMap(([, args]) => (args as { entries: { id: string }[] }).entries.map((e) => e.id));
};

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  invokeMock.mockReset();
  invokeMock.mockResolvedValue(undefined);
  searchAtoms.animeIndex.set([]);
  searchAtoms.animeProfileId.set(null);
  vi.spyOn(anilistApi, "getBootstrap").mockResolvedValue({
    user: { id: 7 } as never,
    lists: listsFixture,
    favourites: { anime: [], people: { characters: [], staff: [] } },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useEnsureAnimeIndex", () => {
  it("indexes user lists on mount without the anilist route", async () => {
    renderHook(() => useEnsureAnimeIndex(), { wrapper });
    await waitFor(() => expect(searchAtoms.animeIndex.get()).toHaveLength(1));
    expect(searchAtoms.animeIndex.get()[0]?.title).toBe("Frieren: Beyond Journey's End");
    expect(searchAtoms.animeProfileId.get()).toBe(7);
    await waitFor(() => expect(upsertedIds()).toContain("anime:21"));
  });

  it("resolves typos from the fresh index", async () => {
    renderHook(() => useEnsureAnimeIndex(), { wrapper });
    await waitFor(() => expect(searchAtoms.animeIndex.get()).toHaveLength(1));
    expect(suggestSpelling("friren", { animeIndex: searchAtoms.animeIndex.get() })).toBe("frieren");
  });

  it("stays empty when logged out", async () => {
    const getBootstrap = vi.spyOn(anilistApi, "getBootstrap").mockResolvedValue(null);
    renderHook(() => useEnsureAnimeIndex(), { wrapper });
    await waitFor(() => expect(getBootstrap).toHaveBeenCalled());
    expect(searchAtoms.animeIndex.get()).toEqual([]);
  });
});
