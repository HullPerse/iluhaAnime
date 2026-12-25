import { describe, expect, it } from "vitest";

import { pickNeighbor, sameAnime } from "@/lib/player/sectionDetection.utils";
import type { PlaylistEntry } from "@/types/player/playback";

const entry = (index: number, filename: string): PlaylistEntry => ({
  index,
  filename,
  title: "",
});

describe("player section detection neighbor", () => {
  it("accepts files of the same anime in the same folder", () => {
    expect(
      sameAnime(
        "D:/Anime/Afro Samurai/Afro Samurai - 01.mkv",
        "D:/Anime/Afro Samurai/Afro Samurai - 02.mkv"
      )
    ).toBe(true);
  });

  it("rejects a different anime in the same folder", () => {
    expect(
      sameAnime(
        "D:/Anime/Mixed/Afro Samurai - 01.mkv",
        "D:/Anime/Mixed/Other Show - 02.mkv"
      )
    ).toBe(false);
  });

  it("requires the same season when both files provide it", () => {
    expect(
      sameAnime("D:/Anime/Show/Show S01E01.mkv", "D:/Anime/Show/Show S02E01.mkv")
    ).toBe(false);
  });

  it("accepts dotted names with an episode title after eNN", () => {
    expect(
      sameAnime(
        "d:/- Загрузки -/Afro Samurai/Afro.Samurai.e01.Pilot.Revenge.mkv",
        "d:/- Загрузки -/Afro Samurai/Afro.Samurai.e02.The.Dream.Reader.mkv"
      )
    ).toBe(true);
  });

  it("skips another anime and picks the next matching episode", () => {
    const entries = [
      entry(0, "D:/Anime/Mixed/Afro Samurai - 01.mkv"),
      entry(1, "D:/Anime/Mixed/Other Show - 01.mkv"),
      entry(2, "D:/Anime/Mixed/Afro Samurai - 02.mkv"),
    ];

    expect(pickNeighbor(entries, 0, entries[0].filename)?.index).toBe(2);
  });

  it("never picks a file from another folder or the current file", () => {
    const entries = [
      entry(0, "D:/Anime/Afro Samurai/Afro Samurai - 01.mkv"),
      entry(1, "D:/Anime/Other/Afro Samurai - 02.mkv"),
    ];

    expect(pickNeighbor(entries, 0, entries[0].filename)).toBeUndefined();
  });
});
