import { expect, it } from "vite-plus/test";
import { radioQualityChoices } from "@/lib/player/radioQuality.utils";

const entries = [320, 256, 128].map((rate, index) => ({
  index,
  filename: `https://pool.anison.fm/AniSonFM(${rate})`,
  title: "a changing song title",
}));

it("recognizes the bitrate siblings in the Anison playlist independently of song metadata", () => {
  expect(radioQualityChoices(entries)).toEqual(
    entries.map((entry, index) => ({ url: entry.filename, bitrate: [320, 256, 128][index] }))
  );
});

it("does not turn a mixed station or media queue into a quality selector", () => {
  expect(radioQualityChoices(entries.slice(0, 1))).toEqual([]);
  expect(
    radioQualityChoices([...entries, { index: 3, filename: "C:/song.mp3", title: "" }])
  ).toEqual([]);
  expect(
    radioQualityChoices([
      entries[0],
      { ...entries[1], filename: "https://other.example/AniSonFM(256)" },
    ])
  ).toEqual([]);
  expect(
    radioQualityChoices([
      entries[0],
      { ...entries[1], filename: "https://pool.anison.fm/OtherRadio(256)" },
    ])
  ).toEqual([]);
});
