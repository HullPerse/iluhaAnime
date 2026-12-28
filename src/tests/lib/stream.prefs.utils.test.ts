import { describe, expect, it } from "vite-plus/test";

import {
  emptyPrefs,
  isNativeVariant,
  normalizeTitlePrefs,
  pickTitleVariant,
  pickVariant,
  preferNativeVariants,
  withQuality,
  withSubVariant,
  withTrack,
  withVariant,
} from "@/lib/player/stream.prefs.utils";
import type { StreamPrefs, StreamVariant } from "@/types/player/stream";

function variant(player: string, id: string, name: string): StreamVariant {
  return {
    id,
    name,
    language: "Озвучка",
    separateStream: true,
    player,
    sourceUrl: "",
  };
}

function subtitle(player: string, id: string, name: string): StreamVariant {
  return {
    id,
    name,
    language: "Субтитры",
    separateStream: true,
    player,
    sourceUrl: "",
  };
}

function prefs(patch: Partial<StreamPrefs> = {}): StreamPrefs {
  return { ...emptyPrefs("animelib", "11"), ...patch };
}

const rows = [
  variant("Kodik", "32416", "AniDUB"),
  variant("Kodik", "32412", "RISE I voices"),
  variant("Anilib", "7", "Субтитры"),
];

const nativeRows = [
  variant("Kodik", "32416", "AniDUB"),
  variant("Animelib", "32416", "AniDUB"),
  variant("Kodik", "32412", "RISE I voices"),
  variant("Animelib", "32412", "RISE I voices"),
  variant("Kodik", "999", "Only Kodik"),
];

describe("stream preferences", () => {
  it("starts with subtitles on and nothing remembered", () => {
    expect(prefs()).toEqual({
      sourceId: "animelib",
      mediaId: "11",
      variantId: "",
      subVariantId: "",
      activeKind: "voice",
      quality: "",
      audioLang: "",
      subLang: "",
      subEnabled: true,
    });
  });

  it("plays the remembered voice-over, not the first row", () => {
    const chosen = pickVariant(rows, prefs({ variantId: "Kodik:32412" }));
    expect(chosen?.name).toBe("RISE I voices");
  });

  it("falls back to another row of the remembered player", () => {
    const chosen = pickVariant(rows, prefs({ variantId: "Kodik:99999" }));
    expect(chosen?.name).toBe("AniDUB");
  });

  it("falls back to the first row when nothing is remembered", () => {
    expect(pickVariant(rows, null)?.id).toBe("32416");
    expect(pickVariant(rows, prefs({ variantId: "Anilib:1" }))?.player).toBe("Anilib");
  });

  it("returns null only when the episode has no rows", () => {
    expect(pickVariant([], prefs({ variantId: "Kodik:32416" }))).toBeNull();
  });

  it("replaces a Kodik mirror with the site's own row for the same team", () => {
    expect(nativeRows.filter(isNativeVariant)).toHaveLength(2);
    expect(preferNativeVariants(nativeRows).map((row) => `${row.player}:${row.id}`)).toEqual([
      "Animelib:32416",
      "Animelib:32412",
      "Kodik:999",
    ]);
  });

  it("plays the native row by default and keeps Teams without one", () => {
    const chosen = pickVariant(nativeRows, null);
    expect(chosen?.player).toBe("Animelib");
    expect(chosen?.id).toBe("32416");
    expect(preferNativeVariants(nativeRows).at(-1)?.id).toBe("999");
  });

  it("maps a remembered Kodik voice-over to the native row of the same team", () => {
    const chosen = pickVariant(nativeRows, prefs({ variantId: "Kodik:32412" }));
    expect(chosen?.player).toBe("Animelib");
    expect(chosen?.id).toBe("32412");
  });

  it("remembers the chosen voice-over and quality", () => {
    const remembered = withQuality(withVariant(prefs(), rows[1]), "720p");
    expect(remembered.variantId).toBe("Kodik:32412");
    expect(remembered.activeKind).toBe("voice");
    expect(remembered.quality).toBe("720p");
  });

  it("remembers the subtitle release without replacing the voice-over", () => {
    const remembered = withSubVariant(
      withVariant(prefs(), rows[1]),
      subtitle("Animelib", "32713", "Crunchyroll.Subtitles"),
    );
    expect(remembered.variantId).toBe("Kodik:32412");
    expect(remembered.subVariantId).toBe("Animelib:32713");
    expect(remembered.activeKind).toBe("sub");
  });

  it("opens the remembered subtitle release only when the title ended on it", () => {
    const titleRows = [...nativeRows, subtitle("Animelib", "32713", "Crunchyroll.Subtitles")];
    expect(
      pickTitleVariant(
        titleRows,
        prefs({ variantId: "Animelib:32412", subVariantId: "Animelib:32713", activeKind: "sub" }),
      )?.id,
    ).toBe("32713");
    expect(
      pickTitleVariant(
        titleRows,
        prefs({ variantId: "Animelib:32412", subVariantId: "Animelib:32713", activeKind: "voice" }),
      )?.id,
    ).toBe("32412");
  });

  it("rolls a legacy subtitle variant back to the first voice-over", () => {
    const titleRows = [...nativeRows, subtitle("Animelib", "32713", "Crunchyroll.Subtitles")];
    expect(
      pickTitleVariant(titleRows, prefs({ variantId: "Animelib:32713", activeKind: "voice" }))?.id,
    ).toBe("32416");
  });

  it("falls back to a voice-over when the remembered subtitle release is gone", () => {
    expect(
      pickTitleVariant(nativeRows, prefs({ subVariantId: "Animelib:32713", activeKind: "sub" }))
        ?.id,
    ).toBe("32416");
  });

  it("keeps a subtitle-only title playable", () => {
    const onlySubtitles = [subtitle("Animelib", "32713", "Crunchyroll.Subtitles")];
    expect(pickTitleVariant(onlySubtitles, null)?.id).toBe("32713");
  });

  it("normalizes a legacy subtitle variant into the subtitle slot", () => {
    const titleRows = [...nativeRows, subtitle("Animelib", "32713", "Crunchyroll.Subtitles")];
    expect(normalizeTitlePrefs(prefs({ variantId: "Animelib:32713" }), titleRows)).toMatchObject({
      variantId: "",
      subVariantId: "Animelib:32713",
      activeKind: "voice",
    });
  });

  it("leaves a voice-over preference untouched", () => {
    const remembered = prefs({ variantId: "Animelib:32412" });
    expect(normalizeTitlePrefs(remembered, nativeRows)).toBe(remembered);
  });

  it("remembers the audio language without touching the subtitle choice", () => {
    const remembered = withTrack(prefs({ subLang: "ru" }), "audio", "AniDUB");
    expect(remembered.audioLang).toBe("AniDUB");
    expect(remembered.subLang).toBe("ru");
  });

  it("turns subtitles off from the track choice", () => {
    const off = withTrack(prefs({ subLang: "ru" }), "sub", "no");
    expect(off.subLang).toBe("no");
    expect(off.subEnabled).toBe(false);
    expect(withTrack(off, "sub", "ru").subEnabled).toBe(true);
  });
});
