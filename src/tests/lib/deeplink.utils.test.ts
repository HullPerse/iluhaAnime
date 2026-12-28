import { describe, expect, it, vi } from "vite-plus/test";
import {
  buildAnimeLink,
  buildMangaLink,
  buildNewsLink,
  buildStreamLink,
  buildTorrentLink,
  ingestDeepLinks,
  isEditablePasteTarget,
  parseAnimeLink,
  parseAnilistAuthCb,
  parseAnilistPageUrl,
  parseNewsLink,
  parsePastedLink,
  parseStreamLink,
  parseTorrentLink,
} from "@/lib/core/system/deeplink.utils";
import type {
  AnimeDeepLink,
  CardGiftDeepLink,
  GiftReceiptDeepLink,
} from "@/lib/core/system/deeplink.utils";
import type { MangaDeepLink } from "@/types/core/deeplink";
import { buildGiftLink } from "@/lib/cards/gift.utils";
import { buildMangaCatalogLink } from "@/lib/manga/catalog.link.utils";
import type { AniListId, TorrentHash } from "@/types/core/types";

vi.mock("@tauri-apps/api/core", async () => {
  const { mockInvoke } = await import("@/tests/mocks");

  return {
    invoke: mockInvoke,
    convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
  };
});

describe("utils/deeplink", () => {
  logicPart4();

  describe("parseAnimeLink", () => {
    it("parses a valid link", () => {
      expect(parseAnimeLink("iluhaanime://anime/anilist/21")).toEqual({
        source: "anilist",
        id: 21,
      });
    });

    it("accepts an uppercase scheme", () => {
      expect(parseAnimeLink("ILUHAANIME://anime/anilist/21")?.id).toBe(21);
    });

    it("rejects wrong shape", () => {
      expect(parseAnimeLink("iluhaanime://anime/collection/abc")).toBeNull();
      expect(parseAnimeLink("iluhaanime://anime/anilist/")).toBeNull();
      expect(parseAnimeLink("iluhaanime://anime/anilist")).toBeNull();
      expect(parseAnimeLink("iluhaanime://anime/anilist/21/extra")).toBeNull();
    });

    it("trims surrounding whitespace and leading zeros", () => {
      expect(parseAnimeLink("  iluhaanime://anime/anilist/21  ")?.id).toBe(21);
      expect(parseAnimeLink("iluhaanime://anime/anilist/007")?.id).toBe(7);
      expect(parseAnimeLink("iluhaanime://anime/anilist/1234567890")?.id).toBe(1234567890);
    });

    it("round-trips through the builder", () => {
      expect(parseAnimeLink(buildAnimeLink(5114 as AniListId))).toEqual({
        source: "anilist",
        id: 5114,
      });
    });
  });

  describe("stream links", () => {
    const SLUG = "21371--sousou-no-frieren-anime";

    it("builds the animelib shape and round-trips it", () => {
      const link = buildStreamLink(SLUG);
      expect(link).toBe(`iluhaanime://stream/animelib/${SLUG}`);
      expect(parseStreamLink(link)).toEqual({ source: "animelib", slug: SLUG });
    });

    it("builds and parses a KickAssAnime link", () => {
      const raw = buildStreamLink("abc123", "kickassanime");
      expect(raw).toBe("iluhaanime://stream/kickassanime/abc123");
      expect(parseStreamLink(raw)).toEqual({ source: "kickassanime", slug: "abc123" });
      expect(parseStreamLink("iluhaanime://stream/kickassanime/abc--123")).toEqual({
        source: "kickassanime",
        slug: "abc--123",
      });
      expect(parseStreamLink("iluhaanime://stream/unknown/abc123")).toBeNull();
    });

    it("is recognized as a pasted link", () => {
      expect(parsePastedLink(buildStreamLink(SLUG))).toEqual({
        kind: "stream",
        link: { source: "animelib", slug: SLUG },
      });
    });

    it("reaches its own open callback instead of the anime one", () => {
      const streams: string[] = [];
      const anime: AnimeDeepLink[] = [];
      ingestDeepLinks(
        [buildStreamLink(SLUG)],
        (link) => {
          anime.push(link);
        },
        () => undefined,
        undefined,
        undefined,
        (link) => {
          streams.push(link.slug);
        },
      );

      expect(streams).toEqual([SLUG]);
      expect(anime).toEqual([]);
    });
  });

  logicPart1();

  logicPart3();
});

function logicPart1() {
  describe("news links", () => {
    it("builds and parses a link with the feed page", () => {
      const link = buildNewsLink(101, 3);
      expect(link).toBe("iluhaanime://news/101?page=3");
      expect(parseNewsLink(link)).toEqual({ id: 101, page: 3 });
    });

    it("defaults the page to one", () => {
      expect(parseNewsLink("iluhaanime://news/101")).toEqual({ id: 101, page: 1 });
    });

    it("routes a news link to the news handler", () => {
      const opened: unknown[] = [];
      let invalid = 0;
      ingestDeepLinks(
        [buildNewsLink(101, 2)],
        () => {
          throw new Error("should not open anime");
        },
        () => {
          invalid += 1;
        },
        undefined,
        undefined,
        undefined,
        (link) => opened.push(link),
      );
      expect(opened).toEqual([{ id: 101, page: 2 }]);
      expect(invalid).toBe(0);
    });
  });

  describe("ingestDeepLinks", () => {
    function setup() {
      const opened: AnimeDeepLink[] = [];
      let invalid = 0;
      const run = (urls: unknown) =>
        ingestDeepLinks(
          urls,
          (link) => {
            opened.push(link);
          },
          () => {
            invalid += 1;
          },
        );

      return { opened, run, invalidCalls: () => invalid };
    }

    it("opens every valid link without flagging", () => {
      const s = setup();
      s.run(["iluhaanime://anime/anilist/21", buildAnimeLink(5114 as AniListId)]);
      expect(s.opened).toEqual([
        { source: "anilist", id: 21 },
        { source: "anilist", id: 5114 },
      ]);
      expect(s.invalidCalls()).toBe(0);
    });

    it("ignores non-array payloads silently", () => {
      const s = setup();
      s.run(null);
      s.run("iluhaanime://anime/anilist/21");
      expect(s.opened).toEqual([]);
      expect(s.invalidCalls()).toBe(0);
    });

    it("flags once for mixed bad entries and keeps the good ones", () => {
      const s = setup();
      s.run(["iluhaanime://anime/anilist/21", "https://evil.example/x", 42, "iluhaanime://nope"]);
      expect(s.opened).toEqual([{ source: "anilist", id: 21 }]);
      expect(s.invalidCalls()).toBe(1);
    });

    it("flags an all-bad batch once", () => {
      const s = setup();
      s.run(["junk", 7]);
      expect(s.opened).toEqual([]);
      expect(s.invalidCalls()).toBe(1);
    });

    it("routes a receipt link to the receipt handler", () => {
      const gifts: CardGiftDeepLink[] = [];
      const receipts: GiftReceiptDeepLink[] = [];
      let invalid = 0;
      ingestDeepLinks(
        [buildGiftLink("gift-1")],
        () => {},
        () => {
          invalid += 1;
        },
        undefined,
        undefined,
        undefined,
        undefined,
        (gift) => gifts.push(gift),
        (receipt) => receipts.push(receipt),
      );
      expect(receipts).toEqual([{ giftId: "gift-1" }]);
      expect(gifts).toEqual([]);
      expect(invalid).toBe(0);
    });
  });
}

function logicPart2() {
  describe("parseTorrentLink", () => {
    it("parses a valid link and lowercases the hash", () => {
      expect(
        parseTorrentLink("iluhaanime://torrent/ABCDEF0123456789ABCDEF0123456789ABCDEF01"),
      ).toEqual({ infoHash: "abcdef0123456789abcdef0123456789abcdef01" });
    });

    it("rejects wrong shape", () => {
      expect(parseTorrentLink("iluhaanime://anime/anilist/21")).toBeNull();
      expect(parseTorrentLink("iluhaanime://torrent/")).toBeNull();
      expect(parseTorrentLink("iluhaanime://torrent/abc")).toBeNull();
      expect(
        parseTorrentLink("iluhaanime://torrent/xyzXYZ0123456789xyzXYZ0123456789xyzXYZ01"),
      ).toBeNull();
      expect(
        parseTorrentLink("iluhaanime://torrent/abcdef0123456789abcdef0123456789abcdef01?x=1"),
      ).toBeNull();
    });

    it("round-trips through the builder", () => {
      const hash = "abcdef0123456789abcdef0123456789abcdef01";
      expect(parseTorrentLink(buildTorrentLink(hash as TorrentHash))).toEqual({
        infoHash: hash,
      });
    });

    it("routes torrent links to the torrent opener", () => {
      const openedAnime: AnimeDeepLink[] = [];
      const openedTorrents: { infoHash: string }[] = [];
      let invalid = 0;
      ingestDeepLinks(
        ["iluhaanime://torrent/abcdef0123456789abcdef0123456789abcdef01"],
        (link) => {
          openedAnime.push(link);
        },
        () => {
          invalid += 1;
        },
        (link) => {
          openedTorrents.push(link);
        },
      );
      expect(openedAnime).toEqual([]);
      expect(openedTorrents).toEqual([{ infoHash: "abcdef0123456789abcdef0123456789abcdef01" }]);
      expect(invalid).toBe(0);
    });

    it("flags torrent links without a torrent opener", () => {
      let invalid = 0;
      ingestDeepLinks(
        ["iluhaanime://torrent/abcdef0123456789abcdef0123456789abcdef01"],
        () => {},
        () => {
          invalid += 1;
        },
      );
      expect(invalid).toBe(1);
    });
  });

  describe("parsePastedLink", () => {
    it("routes both link kinds", () => {
      expect(parsePastedLink("iluhaanime://anime/anilist/21")).toEqual({
        kind: "anime",
        link: { source: "anilist", id: 21 },
      });
      expect(
        parsePastedLink("iluhaanime://torrent/abcdef0123456789abcdef0123456789abcdef01"),
      ).toEqual({
        kind: "torrent",
        link: { infoHash: "abcdef0123456789abcdef0123456789abcdef01" },
      });
    });

    it("ignores non-link text silently", () => {
      expect(parsePastedLink("just some text")).toBeNull();
      expect(parsePastedLink("")).toBeNull();
      expect(parsePastedLink("https://evil.example/anime/21")).toBeNull();
    });

    it("routes magnets to the magnet kind", () => {
      expect(
        parsePastedLink("magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01"),
      ).toEqual({
        kind: "magnet",
        magnet: "magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01",
      });
    });

    it("routes news links to the news kind", () => {
      expect(parsePastedLink("iluhaanime://news/101?page=2")).toEqual({
        kind: "news",
        link: { id: 101, page: 2 },
      });
    });

    it("routes anilist page urls to the anime kind", () => {
      expect(parsePastedLink("https://anilist.co/anime/21/One-Piece")).toEqual({
        kind: "anime",
        link: { source: "anilist", id: 21 },
      });
    });
  });
}

function logicPart3() {
  describe("parseAnilistAuthCallback", () => {
    it("reads the token from the fragment", () => {
      expect(
        parseAnilistAuthCb("iluhaanime://auth/anilist#access_token=abc123&token_type=bearer"),
      ).toEqual({ accessToken: "abc123" });
    });

    it("falls back to the query string", () => {
      expect(parseAnilistAuthCb("iluhaanime://auth/anilist?access_token=abc123")).toEqual({
        accessToken: "abc123",
      });
    });

    it("accepts an uppercase scheme and surrounding whitespace", () => {
      expect(parseAnilistAuthCb("  ILUHAANIME://auth/anilist#access_token=abc123  ")).toEqual({
        accessToken: "abc123",
      });
    });

    it("rejects foreign schemes, wrong paths and extra segments", () => {
      expect(parseAnilistAuthCb("https://anilist.co")).toBeNull();
      expect(parseAnilistAuthCb("iluhaanime://anime/anilist/21")).toBeNull();
      expect(parseAnilistAuthCb("iluhaanime://auth/anilist/extra#access_token=x")).toBeNull();
      expect(parseAnilistAuthCb("iluhaanime://auth/other#access_token=x")).toBeNull();
    });

    it("routes the callback through ingest without flagging", () => {
      const authed: string[] = [];
      let invalid = 0;
      ingestDeepLinks(
        ["iluhaanime://auth/anilist#access_token=abc123"],
        () => {},
        () => {
          invalid += 1;
        },
        undefined,
        (link) => {
          authed.push(link.accessToken);
        },
      );
      expect(authed).toEqual(["abc123"]);
      expect(invalid).toBe(0);
    });

    it("flags the callback when no auth handler is wired", () => {
      let invalid = 0;
      ingestDeepLinks(
        ["iluhaanime://auth/anilist#access_token=abc123"],
        () => {},
        () => {
          invalid += 1;
        },
      );
      expect(invalid).toBe(1);
    });
  });

  logicPart2();

  describe("parseAnilistPageUrl", () => {
    it("parses a bare anime page url", () => {
      expect(parseAnilistPageUrl("https://anilist.co/anime/21")).toEqual({
        source: "anilist",
        id: 21,
      });
    });

    it("accepts a slug and a trailing slash", () => {
      expect(parseAnilistPageUrl("https://anilist.co/anime/21/One-Piece")?.id).toBe(21);
      expect(parseAnilistPageUrl("https://anilist.co/anime/21/")?.id).toBe(21);
    });

    it("accepts an uppercase scheme and host", () => {
      expect(parseAnilistPageUrl("HTTPS://ANILIST.CO/anime/21")?.id).toBe(21);
    });

    it("rejects manga paths, bad ids, and query strings", () => {
      expect(parseAnilistPageUrl("https://anilist.co/manga/21")).toBeNull();
      expect(parseAnilistPageUrl("https://anilist.co/anime/0")).toBeNull();
      expect(parseAnilistPageUrl("https://anilist.co/anime/")).toBeNull();
      expect(parseAnilistPageUrl("https://anilist.co/anime/21?ref=home")).toBeNull();
      expect(parseAnilistPageUrl("https://anilist.co/anime/21#frag")).toBeNull();
      expect(parseAnilistPageUrl("http://anilist.co/anime/21")).toBeNull();
      expect(parseAnilistPageUrl("https://www.anilist.co/anime/21")).toBeNull();
      expect(parseAnilistPageUrl("https://evil.example/anime/21")).toBeNull();
      expect(parseAnilistPageUrl("watch https://anilist.co/anime/21")).toBeNull();
      expect(parseAnilistPageUrl("")).toBeNull();
    });
  });

  describe("isEditablePasteTarget", () => {
    it("detects inputs, textareas, and editors", () => {
      expect(isEditablePasteTarget(document.createElement("input"))).toBe(true);
      expect(isEditablePasteTarget(document.createElement("textarea"))).toBe(true);
      const editor = document.createElement("div");
      editor.setAttribute("contenteditable", "true");
      expect(isEditablePasteTarget(editor)).toBe(true);
    });

    it("passes buttons and null through", () => {
      expect(isEditablePasteTarget(document.createElement("button"))).toBe(false);
      expect(isEditablePasteTarget(document.createElement("div"))).toBe(false);
      expect(isEditablePasteTarget(null)).toBe(false);
    });
  });
}

function logicPart4() {
  it("round-trips the catalog through paste and native ingestion", () => {
    const link = {
      source: "mangapill",
      query: "Манга & #",
      page: 2,
      filters: { statuses: ["on hiatus"] },
    } satisfies Parameters<typeof buildMangaCatalogLink>[0];
    const location = { ...link, filters: { statuses: [...link.filters.statuses] } };
    const raw = buildMangaCatalogLink(location);
    expect(raw).not.toBeNull();
    expect(parsePastedLink(raw ?? "")).toEqual({ kind: "manga", link: location });
    const open = vi.fn();
    const invalid = vi.fn();
    ingestDeepLinks(
      [raw],
      vi.fn(),
      invalid,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      open,
    );
    expect(open).toHaveBeenCalledExactlyOnceWith(location);
    expect(invalid).not.toHaveBeenCalled();
  });

  it("rejects malformed, oversized and out-of-scope catalog link data", () => {
    const prefix = "iluhaanime://manga/catalog?state=";
    const valid = { source: "mangalib", query: "", page: 1, filters: {} };

    for (const value of [
      { ...valid, source: "remanga" },
      { ...valid, page: 1001 },
      { ...valid, query: "Я".repeat(300) },
      { ...valid, filters: { genres: Array.from({ length: 65 }, () => "1") } },
      { ...valid, filters: { proxyUrl: "https://example.com" } },
      { ...valid, showRx: true },
    ]) {
      expect(parsePastedLink(prefix + encodeURIComponent(JSON.stringify(value)))).toBe("invalid");
    }

    expect(parsePastedLink(`${prefix}%XX`)).toBe("invalid");
    expect(parsePastedLink(`${prefix}${"0".repeat(8192)}`)).toBe("invalid");
  });

  it("opens an exact manga translation through paste and native link ingestion", () => {
    const link: MangaDeepLink = { source: "mangalib", id: "206--one-piece", chapterId: "987" };
    const raw = buildMangaLink(link);
    expect(parsePastedLink(raw)).toEqual({ kind: "manga", link });
    const open = vi.fn();
    const invalid = vi.fn();
    ingestDeepLinks(
      [raw],
      vi.fn(),
      invalid,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      open,
    );
    expect(open).toHaveBeenCalledWith(link);
    expect(invalid).not.toHaveBeenCalled();
    expect(parsePastedLink("iluhaanime://manga/mangalib/206--one-piece/%2F987")).toBe("invalid");
    expect(parsePastedLink("iluhaanime://manga/unsupported/206--one-piece/987")).toBe("invalid");
    expect(parsePastedLink("iluhaanime://manga/remanga/one-piece/987")).toBe("invalid");
  });

  it.each([
    { source: "readmanga", id: "ecuba_i_", chapterId: "vol1-0.5" } satisfies MangaDeepLink,
    { source: "asurascans", id: "reincarnator-7ba78ec7", chapterId: "chapter-0" },
    {
      source: "asurascansmy",
      id: "overgeared",
      chapterId: "045de416-50eb-4a1d-936d-516a88f74b4e",
    },
    {
      source: "wamanga",
      id: "99b7b6e4-7c7e-4a93-92d1-2ead150bda47",
      chapterId: "79319247-a3fb-43a3-95b2-cf2ab98be2a3",
    },
  ] satisfies readonly MangaDeepLink[])("opens chapter links from $source", (link) => {
    expect(parsePastedLink(buildMangaLink(link))).toEqual({ kind: "manga", link });
  });

  describe("buildAnimeLink", () => {
    it("builds the exact anilist shape", () => {
      expect(buildAnimeLink(21 as AniListId)).toBe("iluhaanime://anime/anilist/21");
    });
  });
}
