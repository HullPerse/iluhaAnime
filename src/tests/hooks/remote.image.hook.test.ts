import { mockInvoke as invokeMock } from "@/tests/mocks";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useCardsImageProxy } from "@/hooks/cards/image.proxy.hook";
import {
  prefetchRemoteImages,
  resetRemoteImageCache,
  setRemoteImageScope,
  STREAM_COVER_REFERER,
  useRemoteImageStatus,
  useStreamCover,
} from "@/hooks/remote.image.hook";
import { assetUrl } from "@/lib/graphics/image.utils";
import { patchSettings } from "@/store/settings.store";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}));

beforeEach(() => {
  invokeMock.mockReset();
  patchSettings({
    anilistProxyUrl: null,
    animelibProxyUrl: null,
    cardsImageProxyUrl: null,
    dailyProxyUrl: null,
  });
  resetRemoteImageCache();
});

describe("prefetchRemoteImages", () => {
  logicPart1();

  it("uses the card image proxy passed to a visible card", async () => {
    patchSettings({ anilistProxyUrl: "socks5://127.0.0.1:10808" });
    invokeMock.mockResolvedValue({ id: "card-2", path: "C:/images/card-2.jpg" });
    const { result, unmount } = renderHook(() =>
      useRemoteImageStatus(
        "https://s4.anilist.co/file/anilistcdn/card-2.jpg",
        "http://127.0.0.1:7890",
      ),
    );

    await waitFor(() => {
      expect(result.current.src).toBe(assetUrl("C:/images/card-2.jpg"));
    });
    expect(invokeMock).toHaveBeenCalledWith("fetch_remote_image", {
      url: "https://s4.anilist.co/file/anilistcdn/card-2.jpg",
      proxyUrl: "http://127.0.0.1:7890",
    });
    unmount();
  });

  it("drops queued prefetches outside the active screen scope", async () => {
    const resolvers: ((value: unknown) => void)[] = [];
    invokeMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const urls = Array.from({ length: 40 }, (_, index) => `https://example.com/scope-${index}.jpg`);
    const prefetching = prefetchRemoteImages(urls);
    expect(invokeMock).toHaveBeenCalledTimes(4);

    setRemoteImageScope([urls[0] as string]);

    for (const resolve of resolvers) resolve([]);
    await prefetching;

    expect(invokeMock).toHaveBeenCalledTimes(4);
  });

  it("runs a visible card before queued prefetches", async () => {
    const lowResolvers: ((value: unknown) => void)[] = [];
    invokeMock.mockImplementation((command: string) => {
      if (command === "fetch_remote_images") {
        return new Promise((resolve) => {
          lowResolvers.push(resolve);
        });
      }

      return Promise.resolve({ id: "high", path: "C:/images/high.jpg" });
    });
    const urls = Array.from(
      { length: 32 },
      (_, index) => `https://example.com/priority-${index}.jpg`,
    );
    const prefetching = prefetchRemoteImages(urls);
    expect(invokeMock).toHaveBeenCalledTimes(4);

    const { result, unmount } = renderHook(() =>
      useRemoteImageStatus("https://example.com/high.jpg"),
    );
    expect(result.current.src).toBeNull();

    lowResolvers.shift()?.([]);
    await waitFor(() => {
      expect(result.current.src).toBe(assetUrl("C:/images/high.jpg"));
    });
    expect(invokeMock).toHaveBeenCalledWith("fetch_remote_image", {
      url: "https://example.com/high.jpg",
      proxyUrl: undefined,
    });

    for (const resolve of lowResolvers) resolve([]);
    await prefetching;
    unmount();
  });
});

describe("useStreamCover", () => {
  it.each(["cover.imglib.info", "cover.mangalib.me"])(
    "downloads %s through the AnimeLib proxy with its referer",
    async (host) => {
      patchSettings({ animelibProxyUrl: "http://127.0.0.1:7890" });
      invokeMock.mockResolvedValue({ id: "cover-1", path: "C:/images/cover-1.jpg" });
      const { result, unmount } = renderHook(() =>
        useStreamCover(`https://${host}/uploads/anime/1/cover.jpg`),
      );
      expect(result.current).toBeNull();
      await waitFor(() => {
        expect(result.current).toBe(assetUrl("C:/images/cover-1.jpg"));
      });
      expect(invokeMock).toHaveBeenCalledWith("fetch_remote_image", {
        url: "https://cover.imglib.info/uploads/anime/1/cover.jpg",
        referer: STREAM_COVER_REFERER,
        proxyUrl: "http://127.0.0.1:7890",
      });
      unmount();
    },
  );

  it("fetches an AniList preview through the AniList proxy without a referer", async () => {
    patchSettings({ anilistProxyUrl: "socks5://127.0.0.1:10808" });
    invokeMock.mockResolvedValue({ id: "preview-1", path: "C:/images/preview-1.jpg" });
    const { result, unmount } = renderHook(() =>
      useStreamCover("https://img1.ak.crunchyroll.com/i/spire1/episode-1.jpg"),
    );

    await waitFor(() => {
      expect(result.current).toBe(assetUrl("C:/images/preview-1.jpg"));
    });
    expect(invokeMock).toHaveBeenCalledWith("fetch_remote_image", {
      url: "https://img1.ak.crunchyroll.com/i/spire1/episode-1.jpg",
      proxyUrl: "socks5://127.0.0.1:10808",
    });
    unmount();
  });

  it("does not download one cover twice and stays empty for a missing url", async () => {
    invokeMock.mockResolvedValue({ id: "cover-2", path: "C:/images/cover-2.jpg" });
    const url = "https://cover.imglib.info/uploads/anime/2/cover.jpg";
    const first = renderHook(() => useStreamCover(url));
    const second = renderHook(() => useStreamCover(url));
    await waitFor(() => {
      expect(first.result.current).toBe(assetUrl("C:/images/cover-2.jpg"));
      expect(second.result.current).toBe(assetUrl("C:/images/cover-2.jpg"));
    });
    expect(invokeMock).toHaveBeenCalledTimes(1);
    first.unmount();
    second.unmount();

    const missing = renderHook(() => useStreamCover(null));
    expect(missing.result.current).toBeNull();
    expect(invokeMock).toHaveBeenCalledTimes(1);
    missing.unmount();
  });
});

describe("remote image queue invariants", () => {
  it("cleans cancelled queued tasks so a later request starts fresh", async () => {
    const resolvers: ((value: unknown) => void)[] = [];
    invokeMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const urls = Array.from(
      { length: 40 },
      (_, index) => `https://example.com/cancel-${index}.jpg`,
    );
    const prefetching = prefetchRemoteImages(urls);
    expect(resolvers).toHaveLength(4);

    setRemoteImageScope([urls[0]]);
    for (const resolve of resolvers) resolve([]);
    await prefetching;

    invokeMock.mockResolvedValueOnce([{ id: "retried", path: "C:/images/retried.jpg" }]);
    await prefetchRemoteImages([urls[39] as string]);
    expect(invokeMock).toHaveBeenCalledTimes(5);
    expect(invokeMock.mock.calls[4]?.[1]).toEqual({
      urls: [urls[39]],
      proxyUrl: undefined,
    });

    const { result, unmount } = renderHook(() => useRemoteImageStatus(urls[39]));
    expect(result.current.src).toBe(assetUrl("C:/images/retried.jpg"));
    expect(invokeMock).toHaveBeenCalledTimes(5);
    unmount();
  });

  it("promotes a queued prefetch when a visible image requests the same key", async () => {
    const lowResolvers: ((value: unknown) => void)[] = [];
    invokeMock.mockImplementation((command: string) => {
      if (command === "fetch_remote_image") {
        return Promise.resolve({ id: "promoted", path: "C:/images/promoted.jpg" });
      }

      return new Promise((resolve) => {
        lowResolvers.push(resolve);
      });
    });
    const urls = Array.from(
      { length: 40 },
      (_, index) => `https://example.com/promote-${index}.jpg`,
    );
    const prefetching = prefetchRemoteImages(urls);
    expect(lowResolvers).toHaveLength(4);

    const { result, unmount } = renderHook(() => useRemoteImageStatus(urls[32]));
    lowResolvers[0]?.([]);
    await waitFor(() => {
      expect(result.current.src).toBe(assetUrl("C:/images/promoted.jpg"));
    });
    expect(invokeMock.mock.calls[4]?.[0]).toBe("fetch_remote_image");
    expect(invokeMock.mock.calls[4]?.[1]).toEqual({
      url: urls[32],
      proxyUrl: undefined,
    });
    await waitFor(() => {
      expect(lowResolvers).toHaveLength(5);
    });
    for (const resolve of lowResolvers) resolve([]);
    await prefetching;
    unmount();
  });

  it("does not cache in-flight results from before a reset", async () => {
    const resolvers: ((value: unknown) => void)[] = [];
    invokeMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const urls = Array.from({ length: 40 }, (_, index) => `https://example.com/reset-${index}.jpg`);
    const prefetching = prefetchRemoteImages(urls);
    expect(resolvers).toHaveLength(4);

    resetRemoteImageCache();
    resolvers.forEach((resolve, index) => {
      const batch = urls.slice(index * 8, index * 8 + 8).map((url) => ({
        id: url,
        path: `C:/images/stale-${index}.jpg`,
      }));

      resolve(batch);
    });
    await prefetching;

    invokeMock.mockImplementation((command: string) => {
      if (command === "fetch_remote_image") {
        return Promise.resolve({ id: "fresh", path: "C:/images/fresh.jpg" });
      }

      return Promise.resolve([]);
    });
    const { result, unmount } = renderHook(() => useRemoteImageStatus(urls[0]));
    await waitFor(() => {
      expect(result.current.src).toBe(assetUrl("C:/images/fresh.jpg"));
    });
    expect(invokeMock).toHaveBeenCalledTimes(5);
    expect(invokeMock).toHaveBeenLastCalledWith("fetch_remote_image", {
      url: urls[0],
      proxyUrl: undefined,
    });
    unmount();
  });

  it("does not cache a stream cover that resolves after a reset", async () => {
    const resolvers: ((value: unknown) => void)[] = [];
    invokeMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const url = "https://cover.imglib.info/uploads/anime/reset-cover.jpg";
    const first = renderHook(() => useStreamCover(url));
    await waitFor(() => {
      expect(resolvers).toHaveLength(1);
    });

    resetRemoteImageCache();
    resolvers[0]?.({ id: "old-cover", path: "C:/images/old-cover.jpg" });
    first.unmount();
    invokeMock.mockResolvedValue({ id: "new-cover", path: "C:/images/new-cover.jpg" });
    const second = renderHook(() => useStreamCover(url));
    await waitFor(() => {
      expect(second.result.current).toBe(assetUrl("C:/images/new-cover.jpg"));
    });
    expect(invokeMock).toHaveBeenCalledTimes(2);
    second.unmount();
  });
});

function logicPart1() {
  it("skips AniList placeholders in hooks and prefetch without native requests", async () => {
    const url = "https://s4.anilist.co/file/anilistcdn/character/large/default.jpg";
    await prefetchRemoteImages([url]);
    const { result } = renderHook(() => useRemoteImageStatus(url));
    expect(result.current).toEqual({ src: null, failed: false });
    expect(invokeMock).not.toHaveBeenCalled();
  });
  it("waits for an already running request for the same image", async () => {
    let resolveBatch!: (value: unknown) => void;
    invokeMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBatch = resolve;
        }),
    );
    const first = prefetchRemoteImages(["https://example.com/shared.jpg"]);
    let finished = false;
    const second = prefetchRemoteImages(["https://example.com/shared.jpg"]).then(() => {
      finished = true;

      return undefined;
    });
    await Promise.resolve();
    expect(finished).toBe(false);
    resolveBatch([{ id: "shared", path: "C:/images/shared.jpg" }]);
    await Promise.all([first, second]);
    expect(finished).toBe(true);
  });
  it("warms the memory cache with one batch call so a later hook mount needs no invoke", async () => {
    invokeMock.mockResolvedValue([{ id: "blob-1", path: "C:/images/blob-1.jpg" }]);
    await prefetchRemoteImages(["https://example.com/dune.jpg"]);
    expect(invokeMock).toHaveBeenCalledWith("fetch_remote_images", {
      urls: ["https://example.com/dune.jpg"],
      proxyUrl: undefined,
    });

    const { result, unmount } = renderHook(() =>
      useRemoteImageStatus("https://example.com/dune.jpg"),
    );
    expect(result.current.src).toBe(assetUrl("C:/images/blob-1.jpg"));
    expect(result.current.failed).toBe(false);
    unmount();
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });

  it("dedupes the same url prefetched twice", async () => {
    invokeMock.mockResolvedValue([{ id: "blob-dedupe", path: "C:/images/dedupe.jpg" }]);
    await prefetchRemoteImages([
      "https://example.com/dedupe.jpg",
      "https://example.com/dedupe.jpg",
    ]);
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock.mock.calls[0]?.[1]).toEqual({
      urls: ["https://example.com/dedupe.jpg"],
      proxyUrl: undefined,
    });
  });

  it("sends low-priority prefetches in batches of eight", async () => {
    invokeMock.mockImplementation((_command: string, args: { urls: string[] }) =>
      Promise.resolve(
        args.urls.map((url, index) => ({ id: url, path: `C:/images/batch-${index}.jpg` })),
      ),
    );
    const urls = Array.from({ length: 18 }, (_, index) => `https://example.com/batch-${index}.jpg`);

    await prefetchRemoteImages(urls);

    const batchSizes = invokeMock.mock.calls.map(
      (call) => (call[1] as { urls: string[] }).urls.length,
    );
    expect(batchSizes).toEqual([8, 8, 2]);
  });

  it("passes the configured AniList proxy to visible card art", async () => {
    patchSettings({ anilistProxyUrl: "socks5://127.0.0.1:10808" });
    invokeMock.mockResolvedValue({ id: "card-1", path: "C:/images/card-1.jpg" });
    const { result, unmount } = renderHook(() =>
      useRemoteImageStatus("https://s4.anilist.co/file/anilistcdn/card.jpg"),
    );

    await waitFor(() => {
      expect(result.current.src).toBe(assetUrl("C:/images/card-1.jpg"));
    });
    expect(invokeMock).toHaveBeenCalledWith("fetch_remote_image", {
      url: "https://s4.anilist.co/file/anilistcdn/card.jpg",
      proxyUrl: "socks5://127.0.0.1:10808",
    });
    unmount();
  });

  it("inherits the AniList proxy for card art until a card image proxy is set", () => {
    patchSettings({ anilistProxyUrl: "socks5://127.0.0.1:10808", cardsImageProxyUrl: null });
    const inherited = renderHook(() => useCardsImageProxy());
    expect(inherited.result.current).toBe("socks5://127.0.0.1:10808");
    inherited.unmount();

    patchSettings({ cardsImageProxyUrl: "http://127.0.0.1:7890" });
    const overridden = renderHook(() => useCardsImageProxy());
    expect(overridden.result.current).toBe("http://127.0.0.1:7890");
    overridden.unmount();
  });
}
