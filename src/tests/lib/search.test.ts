import { describe, expect, it } from "vite-plus/test";

import { isTagLikeQuery, parseIntent, tokenizeIntent } from "@/lib/core/search/intent.utils";

import {
  dedupAnimeResults,
  filterAnimeResults,
  sortAnimeResults,
} from "@/lib/core/text/results.utils";
import { mapError } from "@/lib/core/torrent/rutracker.utils";
import { normalizeIpcError } from "@/lib/core/system/ipc.error.utils";
import {
  fuzzyScoreNormalized,
  matchOperatorTerms,
  parseOperatorTerms,
} from "@/lib/search/search.score.utils";
import {
  fuzzyMatchScore,
  getInlineCompletion,
  getSearchSuggestions,
  groupSuggestions,
  normalizeSearchText,
  suggestSpelling,
  suggestSpellings,
} from "@/lib/core/anilist/suggestions.utils";

import type { SearchAnimeSuggestion } from "@/types/search/search";
import type { SearchFilters, SearchSuggestion, SortKey } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

describe("search/intent", () => {
  describe("tokenizeIntent", () => {
    it("returns spans for known filter tokens", () => {
      expect(tokenizeIntent("studio=MAPPA frieren")).toEqual([
        { start: 0, end: 12, key: "studio", op: "=", value: "MAPPA" },
      ]);
    });

    it("keeps quoted values in one span", () => {
      const query = 'genre="sci fi" frieren';
      const tokens = tokenizeIntent(query);
      expect(tokens).toHaveLength(1);
      expect(query.slice(tokens[0].start, tokens[0].end)).toBe('genre="sci fi"');
    });
    it("matches parseIntent filter keys", () => {
      const query = 'studio=MAPPA year=2024 genre="sci fi" frieren';
      const keys = tokenizeIntent(query)
        .map((t) => t.key)
        .sort();
      expect(keys).toEqual(Object.keys(parseIntent(query).rawFilters).sort());
    });
  });

  describe("parseIntent operators", () => {
    it("parses numeric comparisons for year and rating", () => {
      const intent = parseIntent("year>2020 rating>=8");
      expect(intent.cleanQuery).toBe("");
      expect(intent.yearOps).toEqual([{ op: ">", value: 2020 }]);
      expect(intent.ratingOps).toEqual([{ op: ">=", value: 8 }]);
    });

    it("collects string negations without touching exact filters", () => {
      const intent = parseIntent("status!=completed studio!=MAPPA year=2024");
      expect(intent.year).toBe(2024);
      expect(intent.status).toBeUndefined();
      expect(intent.negations).toEqual([
        { key: "status", value: "completed" },
        { key: "studio", value: "MAPPA" },
      ]);
    });

    it("treats = like an exact match", () => {
      const intent = parseIntent("year=2024");
      expect(intent.year).toBe(2024);
      expect(intent.yearOps).toEqual([]);
    });

    it("parses episodes exact and comparisons", () => {
      const exact = parseIntent("episodes=24");
      expect(exact.episodes).toBe(24);
      const range = parseIntent("episodes>12 episodes!=24");
      expect(range.episodesOps).toEqual([
        { op: ">", value: 12 },
        { op: "!=", value: 24 },
      ]);
    });
    it("parses sort field with optional direction", () => {
      expect(parseIntent("sort=rating")).toMatchObject({ sortBy: "rating", sortDir: "desc" });
      expect(parseIntent("sort=name:asc")).toMatchObject({ sortBy: "name", sortDir: "asc" });
      expect(parseIntent("sort=year")).toMatchObject({ sortBy: "year", sortDir: "desc" });
      expect(parseIntent("sort=season").sortBy).toBeUndefined();
    });

    it("parses progress exact and comparisons", () => {
      const intent = parseIntent("progress=0 progress>5");
      expect(intent.progress).toBe(0);
      expect(intent.progressOps).toEqual([{ op: ">", value: 5 }]);
    });

    it("parses date in year, RU, and ISO forms", () => {
      expect(parseIntent("date=2024").dateConds).toEqual([
        { op: "=", iso: "2024", yearOnly: true },
      ]);
      expect(parseIntent('date="31.01.2025"').dateConds).toEqual([
        { op: "=", iso: "2025-01-31", yearOnly: false },
      ]);
      expect(parseIntent("date>=2025-01-31").dateConds).toEqual([
        { op: ">=", iso: "2025-01-31", yearOnly: false },
      ]);
      expect(parseIntent("date >= 2024").dateConds).toEqual([
        { op: ">=", iso: "2024", yearOnly: true },
      ]);
    });
  });

  describe("parseIntent approximate and range", () => {
    it("desugars ~= into a tolerance band with defaults", () => {
      expect(parseIntent("year~=2020").yearOps).toEqual([
        { op: ">=", value: 2018 },
        { op: "<=", value: 2022 },
      ]);
      expect(parseIntent("year~=2020").cleanQuery).toBe("");
    });

    it("honors custom tolerances", () => {
      const intent = parseIntent("rating~=8", { year: 2, rating: 0, episodes: 2, progress: 5 });
      expect(intent.ratingOps).toEqual([
        { op: ">=", value: 8 },
        { op: "<=", value: 8 },
      ]);
    });

    it("desugars from...to ranges with open and swapped ends", () => {
      expect(parseIntent("year=2015...2020").yearOps).toEqual([
        { op: ">=", value: 2015 },
        { op: "<=", value: 2020 },
      ]);
      expect(parseIntent("year=2015...").yearOps).toEqual([{ op: ">=", value: 2015 }]);
      expect(parseIntent("year=...2020").yearOps).toEqual([{ op: "<=", value: 2020 }]);
      expect(parseIntent("year=2020...2015").yearOps).toEqual([
        { op: ">=", value: 2015 },
        { op: "<=", value: 2020 },
      ]);
    });

    it("desugars date ranges", () => {
      expect(parseIntent('date="01.01.2020...31.12.2020"').dateConds).toEqual([
        { op: ">=", iso: "2020-01-01", yearOnly: false },
        { op: "<=", iso: "2020-12-31", yearOnly: false },
      ]);
    });
  });

  describe("parseIntent tag alias", () => {
    it("treats tag as genre", () => {
      expect(parseIntent('tag="sci fi"').genre).toBe("sci fi");
    });

    it("merges tag with genre as an OR group", () => {
      expect(parseIntent("genre=action tag=comedy").genre).toBe("action|comedy");
    });

    it("maps tag negations to genre", () => {
      expect(parseIntent("tag!=comedy").negations).toEqual([{ key: "genre", value: "comedy" }]);
    });
  });

  describe("isTagLikeQuery", () => {
    it("treats equals queries and key prefixes as tag-like", () => {
      expect(isTagLikeQuery("year=2", "year 2")).toBe(true);
      expect(isTagLikeQuery("ye", "ye")).toBe(true);
      expect(isTagLikeQuery("status", "status")).toBe(true);
    });

    it("treats plain title text and single letters as not tag-like", () => {
      expect(isTagLikeQuery("nar", "nar")).toBe(false);
      expect(isTagLikeQuery("s", "s")).toBe(false);
    });
  });
});

describe("search/quality", () => {
  const { INDEX, top } = logicPart5();

  describe("search quality oracle", () => {
    it("echoes the exact query for one-click repeat", () => {
      expect(top("frieren: beyond journey's end")).toBe("Frieren: Beyond Journey's End");
      expect(top("attack on titan")).toBe("Attack on Titan");
    });

    it("resolves prefixes to the best title", () => {
      expect(top("frie")).toBe("Frieren: Beyond Journey's End");
      expect(top("attack")).toBe("Attack on Titan");
    });

    it("resolves aliases", () => {
      expect(top("sousou no frieren")).toBe("Frieren: Beyond Journey's End");
      expect(top("shingeki")).toBe("Attack on Titan");
    });

    it("prefers the base title over a sequel with a small popularity edge", () => {
      const family: SearchAnimeSuggestion[] = [
        {
          aliases: [],
          favourite: false,
          id: 10,
          score: 8,
          status: "FINISHED",
          title: "Jujutsu Kaisen",
        },
        {
          aliases: [],
          favourite: true,
          id: 11,
          score: 10,
          status: "FINISHED",
          title: "Jujutsu Kaisen 0",
        },
      ];
      expect(getSearchSuggestions("jujuts", { animeIndex: family })[0]?.value).toBe(
        "Jujutsu Kaisen",
      );
    });

    it("resolves typos through the spelling fallback", () => {
      expect(top("friren")).toBe("Frieren: Beyond Journey's End");
    });

    it("falls back to the title when a release name is pasted", () => {
      const index: SearchAnimeSuggestion[] = [
        {
          aliases: [],
          favourite: false,
          id: 1,
          score: 8,
          season: null,
          seasonYear: 1988,
          status: "FINISHED",
          title: "AKIRA",
        },
      ];
      expect(getSearchSuggestions("AKIRA S01E05 1080p", { animeIndex: index })[0]?.value).toBe(
        "AKIRA",
      );
      expect(getSearchSuggestions("AKIRA Episode 5 [1080p]", { animeIndex: index })[0]?.value).toBe(
        "AKIRA",
      );
      expect(
        getSearchSuggestions("[SubsPlease] AKIRA - 05 [1080p]", { animeIndex: index })[0]?.value,
      ).toBe("AKIRA");
      expect(getSearchSuggestions("1080p", { animeIndex: index })).toEqual([]);

      const pair: SearchAnimeSuggestion[] = [
        {
          aliases: [],
          favourite: false,
          id: 2,
          score: 9,
          season: null,
          seasonYear: 2007,
          status: "FINISHED",
          title: "Afro Samurai",
        },
        {
          aliases: [],
          favourite: true,
          id: 3,
          score: 10,
          season: null,
          seasonYear: 2007,
          status: "FINISHED",
          title: "AFRO SAMURAI Movie",
        },
      ];
      expect(
        getSearchSuggestions("Afro Samurai S01E05 1080p", { animeIndex: pair })[0]?.value,
      ).toBe("Afro Samurai");

      const dual: SearchAnimeSuggestion[] = [
        {
          aliases: [],
          favourite: false,
          id: 4,
          score: 7,
          season: null,
          seasonYear: 1999,
          status: "FINISHED",
          title: "Dual! Parallel Trouble Adventure",
        },
      ];
      expect(
        getSearchSuggestions("Dual! Parallel Trouble Adventure", { animeIndex: dual })[0]?.value,
      ).toBe("Dual! Parallel Trouble Adventure");
    });

    it("prefers history matches learned by selection", () => {
      const value = getSearchSuggestions("frieren 108", {
        animeIndex: INDEX,
        history: ["frieren 1080p"],
        limit: 5,
      })[0]?.value;
      expect(value).toBe("frieren 1080p");
    });

    it("keeps collection titles above plain history", () => {
      const value = getSearchSuggestions("nar", {
        animeIndex: [],
        collectionItems: [{ title: "Naruto", altTitles: [] }],
        history: ["naruto shippuden filler"],
        limit: 5,
      })[0]?.value;
      expect(value).toBe("Naruto");
    });
  });
});

describe("search/ranking", () => {
  describe("ml phase1 - normalize parity", () => {
    it("strips diacritics like Rust NFKD", () => {
      expect(normalizeSearchText("  Frieren   S02  ")).toBe("frieren s02");
      expect(normalizeSearchText("ЖЁсткий  Тест")).toBe("жесткии тест");
      expect(normalizeSearchText("café")).toBe("cafe");
      expect(normalizeSearchText("Friéren_S02")).toBe("frieren s02");
    });

    it("fuzzyScore still prefers exact > prefix", () => {
      expect(fuzzyMatchScore("frieren", "Frieren")).toBeGreaterThan(
        fuzzyMatchScore("friren", "Frieren") ?? -1,
      );
    });
  });

  describe("ml phase1 - TTL", () => {
    it("keeps Cyrillic ё matching after normalization changes", () => {
      const idx: SearchAnimeSuggestion[] = [
        {
          id: 1,
          title: "Жёсткий тест",
          aliases: [],
          status: "COMPLETED",
          score: 0,
          favourite: false,
        },
      ];
      const sug = getSearchSuggestions("жесткий", { animeIndex: idx });
      expect(sug.length).toBeGreaterThan(0);
      expect(sug[0].value).toBe("Жёсткий тест");
    });
  });
});

describe("search/results", () => {
  const sortItems: Anime[] = [
    {
      category: "",
      leechers: 5,
      link: "",
      magnet: "",
      seeders: 10,
      size: "100 MiB",
      title: "A",
      torrent: "",
    },
    {
      category: "",
      leechers: 3,
      link: "",
      magnet: "",
      seeders: 20,
      size: "200 MiB",
      title: "B",
      torrent: "",
    },
    {
      category: "",
      leechers: 10,
      link: "",
      magnet: "",
      seeders: 5,
      size: "50 MiB",
      title: "C",
      torrent: "",
    },
  ];

  const filterItems: Anime[] = [
    {
      category: "",
      leechers: 5,
      link: "",
      magnet: "magnet:?xt=1",
      seeders: 10,
      size: "1 GiB",
      title: "[Group] Show [1080p][HEVC][MultiSub][RUS]",
      torrent: "",
    },
    {
      category: "",
      leechers: 3,
      link: "",
      magnet: "",
      seeders: 8,
      size: "500 MiB",
      title: "[Group] Show [720p][x264][ENG]",
      torrent: "",
    },
    {
      category: "",
      leechers: 2,
      link: "",
      magnet: "magnet:?xt=2",
      seeders: 5,
      size: "200 MiB",
      title: "[Group] Show [480p][HEVC]",
      torrent: "",
    },
    {
      category: "",
      leechers: 1,
      link: "",
      magnet: "",
      seeders: 2,
      size: "800 MiB",
      title: "[Different] Show [1080p][x264][Dual-Audio]",
      torrent: "",
    },
  ];

  const defaultFilters: SearchFilters = {
    codec: "all",
    hasMagnet: false,
    language: "all",
    minSeeders: 0,
    quality: "all",
    sizeMax: 0,
    sizeMin: 0,
  };

  const filters = (overrides: Partial<SearchFilters>): SearchFilters => ({
    ...defaultFilters,
    ...overrides,
  });

  logicPart4({ sortItems, filterItems, defaultFilters, filters });
});

describe("search/rutracker", () => {
  const identity = (key: string) => key;

  describe("mapError", () => {
    it("preserves the session error from the native command", () => {
      expect(mapError(normalizeIpcError("session_failed"), identity)).toBe(
        "search.rutracker.err.session.failed",
      );
    });

    it("maps the blocked code to the anti-bot hint", () => {
      expect(mapError("blocked: anti-bot challenge on rutracker", identity)).toBe(
        "search.rutracker.err.blocked",
      );
    });

    it("maps the wrong-credentials code without the detail", () => {
      expect(mapError("wrong_credentials", identity)).toBe(
        "search.rutracker.err.wrong.credentials",
      );
    });

    it("appends the detail to the network label", () => {
      expect(mapError("network: Connection failed: timeout", identity)).toBe(
        "search.rutracker.err.network\nConnection failed: timeout",
      );
    });

    it("falls back to the unknown label for new codes", () => {
      expect(mapError("something_new: detail", identity)).toBe("search.rutracker.err.unknown");
    });
  });
});

describe("search/suggestions", () => {
  const { animeIndex } = logicPart2();

  describe("search suggestions", () => {
    logicPart3({ animeIndex });

    it("rejects multi-word queries missing a word", () => {
      expect(fuzzyMatchScore("frieren zzz", "Frieren: Beyond Journey's End")).toBeNull();
    });

    it.each([
      ["frieren", "Frieren: Beyond Journey's End"],
      ["friren", "Frieren"],
      ["attack titan", "Attack on Titan"],
      ["^frie", "Frieren: Beyond Journey's End"],
      ["^basket", "Frieren: Beyond Journey's End"],
      ["end$", "Frieren: Beyond Journey's End"],
      ["^journey$", "Frieren: Beyond Journey's End"],
      ["'frier", "Frieren: Beyond Journey's End"],
      ["frieren !basket", "Frieren: Beyond Journey's End"],
      ["frieren !journey", "Frieren: Beyond Journey's End"],
      ["steins gate", "Steins;Gate 0"],
      ["cowboy bebop", "Cowboy Bebop: The Movie"],
      ["", "Frieren"],
      ["   ", "Frieren"],
    ])("pre-normalized path matches query-aware path for %s vs %s", (query, candidate) => {
      const expected = fuzzyMatchScore(query, candidate);
      const terms = parseOperatorTerms(query);
      const normalizedCandidate = normalizeSearchText(candidate);
      const actual = terms
        ? matchOperatorTerms(terms, normalizedCandidate)
        : fuzzyScoreNormalized(normalizeSearchText(query), normalizedCandidate);
      expect(actual).toBe(expected);
    });

    it("returns identical typo corrections on repeated calls with shared options", () => {
      const options = { animeIndex, history: ["Naruto Shippuden"] };
      const first = getSearchSuggestions("naruto shipuden", options);
      const second = getSearchSuggestions("naruto shipuden", options);
      expect(second).toEqual(first);
      expect(first.some((s) => s.value === "Naruto Shippuden")).toBe(true);
    });

    it("rebuilds typo correction when history changes under a shared anime index", () => {
      const stale = getSearchSuggestions("naruto shipuden", {
        animeIndex,
        history: ["Alpha Beta"],
      });
      expect(stale.some((s) => s.value === "Naruto Shippuden")).toBe(false);
      const fresh = getSearchSuggestions("naruto shipuden", {
        animeIndex,
        history: ["Naruto Shippuden"],
      });
      expect(fresh.some((s) => s.value === "Naruto Shippuden")).toBe(true);
    });

    it("resolves the rank-bench calibration rows", () => {
      const index: SearchAnimeSuggestion[] = [
        {
          aliases: [],
          favourite: false,
          id: 1,
          score: null,
          status: "PLANNING",
          title: "Steins;Gate",
        },
        {
          aliases: [],
          favourite: false,
          id: 2,
          score: null,
          status: "PLANNING",
          title: "Tonari no Totoro",
        },
        {
          aliases: [],
          favourite: false,
          id: 3,
          score: null,
          status: "PLANNING",
          title: "Shingeki no Kyojin OVA",
        },
      ];
      const options = { animeIndex: index, history: ["мстители"] };
      expect(getSearchSuggestions("stains gate", options)[0]?.value).toBe("Steins;Gate");
      expect(getSearchSuggestions("totoro tonari", options)[0]?.value).toBe("Tonari no Totoro");
      expect(getSearchSuggestions("SHINGEKI NO KYOJIN", options)[0]?.value).toBe(
        "Shingeki no Kyojin OVA",
      );
      expect(getSearchSuggestions("мстител", options)[0]?.value).toBe("мстители");
    });

    it("ranks tag hints above collection titles for tag-like queries", () => {
      const suggestions = getSearchSuggestions("yea", {
        scope: "filter",
        collectionItems: [{ title: "Year One" }],
        extraValues: [{ value: "year=2020" }],
      });
      expect(suggestions[0]?.value).toBe("year=2020");
    });

    it("keeps collection titles above tag hints for plain text", () => {
      const suggestions = getSearchSuggestions("ar", {
        scope: "filter",
        collectionItems: [{ title: "Naruto" }],
        extraValues: [{ value: "year=2020" }],
      });
      expect(suggestions[0]?.value).toBe("Naruto");
    });
  });

  logicPart1({ animeIndex });
});

function logicPart1({
  animeIndex,
}: {
  animeIndex: import("@/types/search/search").SearchAnimeSuggestion[];
}) {
  describe("suggestSpelling", () => {
    it("corrects a typo from anime titles", () => {
      expect(suggestSpelling("friren", { animeIndex, symSpell: true })).toBe("frieren");
    });

    it("stays silent on exact matches", () => {
      expect(suggestSpelling("frieren", { animeIndex, symSpell: true })).toBeNull();
    });

    it("stays silent when symspell is disabled", () => {
      expect(suggestSpelling("friren", { animeIndex, symSpell: false })).toBeNull();
    });

    it("matches the top suggestSpellings entry", () => {
      const top = suggestSpellings("friren", { animeIndex, symSpell: true }, 3)[0] ?? null;
      expect(suggestSpelling("friren", { animeIndex, symSpell: true })).toBe(top);
    });
  });

  describe("suggestSpellings", () => {
    it("returns a single correction for a one-candidate typo", () => {
      expect(suggestSpellings("friren", { animeIndex, symSpell: true }, 3)).toEqual(["frieren"]);
    });

    it("returns best-first variants capped by the limit", () => {
      const options = { animeIndex, history: ["frieren", "frisen"], symSpell: true };
      expect(suggestSpellings("friren", options, 3)).toEqual(["frieren", "frisen"]);
      expect(suggestSpellings("friren", options, 1)).toEqual(["frieren"]);
    });

    it("stays silent on exact matches, short queries, and disabled symspell", () => {
      expect(suggestSpellings("frieren", { animeIndex, symSpell: true }, 3)).toEqual([]);
      expect(suggestSpellings("fr", { animeIndex, symSpell: true }, 3)).toEqual([]);
      expect(suggestSpellings("friren", { symSpell: true }, 3)).toEqual([]);
      expect(suggestSpellings("friren", { animeIndex, symSpell: false }, 3)).toEqual([]);
    });
  });

  describe("groupSuggestions spell pinning", () => {
    it("orders the spell section before higher-scored sections", () => {
      const { items, sections } = groupSuggestions([
        { kind: "anime", score: 900, value: "Frieren: Beyond Journey's End" },
        { kind: "spell", score: 0, value: "frieren" },
        { kind: "history", score: 700, value: "frieren 1080p" },
      ]);
      expect(sections[0]?.kind).toBe("spell");
      expect(items[0]?.value).toBe("frieren");
      expect(sections[0]).toMatchObject({ startIndex: 0, endIndex: 1 });
    });

    it("keeps multiple corrections in best-first order", () => {
      const { items } = groupSuggestions([
        { kind: "spell", score: 0, value: "frieren" },
        { kind: "spell", score: 0, value: "frisen" },
      ]);
      expect(items.map((entry) => entry.value)).toEqual(["frieren", "frisen"]);
    });
  });
}

function logicPart2() {
  const animeIndex: SearchAnimeSuggestion[] = [
    {
      aliases: ["Sousou no Frieren"],
      favourite: true,
      id: 1,
      score: 95,
      status: "COMPLETED",
      title: "Frieren: Beyond Journey's End",
    },
    {
      aliases: [],
      favourite: false,
      id: 2,
      score: 0,
      status: "PLANNING",
      title: "Fruits Basket",
    },
  ];

  return { animeIndex };
}

function logicPart3({
  animeIndex,
}: {
  animeIndex: import("@/types/search/search").SearchAnimeSuggestion[];
}) {
  it("normalizes punctuation and diacritics", () => {
    expect(normalizeSearchText("  Friéren_S02  ")).toBe("frieren s02");
  });

  it("prefers exact and prefix matches over fuzzy matches", () => {
    expect(fuzzyMatchScore("frieren", "Frieren")).toBeGreaterThan(
      fuzzyMatchScore("frier", "Frieren") ?? -1,
    );
    expect(fuzzyMatchScore("friren", "Frieren")).not.toBeNull();
  });

  it("uses AniList favourites and status as a secondary ranking signal", () => {
    const suggestions = getSearchSuggestions("fr", {
      animeIndex,
      limit: 5,
    });
    expect(suggestions[0]?.value).toBe("Frieren: Beyond Journey's End");
    expect(suggestions[0]?.kind).toBe("anime");
  });

  it("hides backend anime suggestions when AniList is not authenticated", () => {
    const backendSuggestions: SearchSuggestion[] = [
      {
        kind: "anime",
        score: 900,
        value: "Frieren: Beyond Journey's End",
      },
      {
        kind: "history",
        score: 700,
        value: "frieren 1080p",
      },
    ];
    const hidden = getSearchSuggestions("fri", {
      animeEnabled: false,
      backendSuggestions,
      limit: 5,
    });
    expect(hidden.map((item) => item.kind)).not.toContain("anime");
    expect(hidden).toContainEqual(expect.objectContaining({ value: "frieren 1080p" }));

    const shown = getSearchSuggestions("fri", {
      animeEnabled: true,
      backendSuggestions,
      limit: 5,
    });
    expect(shown.map((item) => item.kind)).toContain("anime");
  });

  it("learns from repeated and selected history without duplicating values", () => {
    const suggestions = getSearchSuggestions("fri", {
      animeIndex: [],
      history: ["frieren 1080p", "frieren bd"],
      queryStats: {
        "frieren 1080p": {
          count: 10,
          lastUsedAt: Date.now(),
          selectedCount: 2,
        },
      },
      suggestionStats: {},
      limit: 5,
    });
    expect(suggestions[0]?.value).toBe("frieren 1080p");
    expect(new Set(suggestions.map((item) => item.value)).size).toBe(suggestions.length);
  });

  it("penalizes ignored suggestions and supports scope filtering", () => {
    const suggestions = getSearchSuggestions("fri", {
      animeIndex,
      scope: "player",
      suggestionStats: {
        "frieren: beyond journey's end": {
          count: 0,
          ignoredCount: 3,
          lastUsedAt: Date.now(),
          selectedCount: 0,
        },
      },
    });
    expect(suggestions).toEqual([]);
  });

  it("returns only prefix completions for ghost text", () => {
    const suggestions = getSearchSuggestions("fr", { animeIndex });
    expect(getInlineCompletion("fr", suggestions)).toBe("Frieren: Beyond Journey's End");
    expect(getInlineCompletion("x", suggestions)).toBeNull();
  });

  it("matches multi-word queries against distinct words", () => {
    const match = fuzzyMatchScore("frieren journey", "Frieren: Beyond Journey's End");
    expect(match).not.toBeNull();
    expect(fuzzyMatchScore("frieren journey", "Fruits Basket")).toBeNull();
    expect(match ?? -1).toBeGreaterThan(500);
  });

  it("prefers matches at word boundaries over mid-word substrings", () => {
    const atBoundary = fuzzyMatchScore("att", "Attack on Titan");
    const midWord = fuzzyMatchScore("att", "Somewhere in Battle Tactics");
    expect(atBoundary).not.toBeNull();
    expect(atBoundary ?? -1).toBeGreaterThan(midWord ?? -1);
  });
}

function logicPart4({
  sortItems,
  filterItems,
  defaultFilters,
  filters,
}: {
  sortItems: import("@/types/torrent/torrent").Anime[];
  filterItems: import("@/types/torrent/torrent").Anime[];
  defaultFilters: import("@/types/search/search").SearchFilters;
  filters: (
    overrides: Partial<import("@/types/search/search").SearchFilters>,
  ) => import("@/types/search/search").SearchFilters;
}) {
  describe("sortAnimeResults", () => {
    it.each([
      { key: "seeders", dir: "desc", first: "B", last: "C" },
      { key: "seeders", dir: "asc", first: "C", last: "B" },
      { key: "leechers", dir: "desc", first: "C", last: "B" },
      { key: "leechers", dir: "asc", first: "B", last: "C" },
      { key: "size", dir: "desc", first: "B", last: "C" },
      { key: "size", dir: "asc", first: "C", last: "B" },
    ] satisfies readonly { key: SortKey; dir: "asc" | "desc"; first: string; last: string }[])(
      "sorts by $key $dir",
      ({ key, dir, first, last }) => {
        const sorted = sortAnimeResults(sortItems, key, dir) ?? [];
        expect(sorted[0].title).toBe(first);
        expect(sorted[2].title).toBe(last);
      },
    );

    it("merges duplicate releases keeping the best seeded", () => {
      const dupes: Anime[] = [
        { ...sortItems[0], link: "a", seeders: 4 },
        { ...sortItems[0], link: "b", seeders: 30 },
        { ...sortItems[1], link: "c" },
      ];
      const merged = dedupAnimeResults(dupes) ?? [];
      expect(merged).toHaveLength(2);
      expect(merged.find((item) => item.link === "b")?.seeders).toBe(30);
    });
  });

  describe("filterAnimeResults", () => {
    it("passes all with default filters", () => {
      expect(filterAnimeResults(filterItems, defaultFilters)).toHaveLength(4);
    });

    it("filters by minSeeders", () => {
      const result = filterAnimeResults(filterItems, filters({ minSeeders: 8 })) ?? [];
      expect(result).toHaveLength(2);
      expect(result[0].title).toContain("1080p");
      expect(result[1].title).toContain("720p");
    });

    it("filters by hasMagnet", () => {
      const result = filterAnimeResults(filterItems, filters({ hasMagnet: true })) ?? [];
      expect(result).toHaveLength(2);
      expect(result.every((i) => i.magnet.startsWith("magnet:"))).toBe(true);
    });

    it("filters by quality 1080p", () => {
      const result = filterAnimeResults(filterItems, filters({ quality: "1080p" })) ?? [];
      expect(result).toHaveLength(2);
      expect(result.every((i) => i.title.includes("1080p"))).toBe(true);
    });

    it("filters by language ru", () => {
      const result = filterAnimeResults(filterItems, filters({ language: "ru" })) ?? [];
      expect(result).toHaveLength(1);
      expect(result[0].title).toContain("RUS");
    });

    it("filters by language dual audio", () => {
      const result = filterAnimeResults(filterItems, filters({ language: "dual" })) ?? [];
      expect(result).toHaveLength(1);
      expect(result[0].title).toContain("Dual-Audio");
    });

    it("filters by size min 600 MiB", () => {
      const result = filterAnimeResults(filterItems, filters({ sizeMin: 600 })) ?? [];
      expect(result).toHaveLength(2);
      expect(result[0].title).toContain("1080p");
      expect(result[1].title).toContain("1080p");
    });

    it("filters by size max 300 MiB", () => {
      const result = filterAnimeResults(filterItems, filters({ sizeMax: 300 })) ?? [];
      expect(result).toHaveLength(1);
      expect(result[0].title).toContain("480p");
    });

    it("filters by size range 300-900 MiB", () => {
      expect(filterAnimeResults(filterItems, filters({ sizeMin: 300, sizeMax: 900 }))).toHaveLength(
        2,
      );
    });

    it("filters by codec HEVC", () => {
      const result = filterAnimeResults(filterItems, filters({ codec: "HEVC" })) ?? [];
      expect(result).toHaveLength(2);
      expect(result.every((i) => i.title.includes("HEVC"))).toBe(true);
    });

    it("filters by codec x264", () => {
      expect(filterAnimeResults(filterItems, filters({ codec: "x264" })) ?? []).toHaveLength(2);
    });

    it("combines multiple filters", () => {
      const result =
        filterAnimeResults(
          filterItems,
          filters({ hasMagnet: true, minSeeders: 3, quality: "1080p" }),
        ) ?? [];
      expect(result).toHaveLength(1);
      expect(result[0].title).toContain("[Group] Show [1080p]");
    });
  });
}

function logicPart5() {
  const INDEX: SearchAnimeSuggestion[] = [
    {
      aliases: ["Sousou no Frieren"],
      favourite: true,
      id: 1,
      score: 95,
      status: "COMPLETED",
      title: "Frieren: Beyond Journey's End",
    },
    {
      aliases: [],
      favourite: false,
      id: 2,
      score: 0,
      status: "PLANNING",
      title: "Fruits Basket",
    },
    {
      aliases: ["Shingeki no Kyojin"],
      favourite: false,
      id: 3,
      score: 87,
      status: "FINISHED",
      title: "Attack on Titan",
    },
  ];

  function top(query: string, extra: Record<string, unknown> = {}): string | undefined {
    return getSearchSuggestions(query, { animeIndex: INDEX, limit: 5, ...extra })[0]?.value;
  }

  return { INDEX, top };
}
