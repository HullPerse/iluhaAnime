import { expect, it } from "vite-plus/test";
import { parseMediaUrl } from "@/lib/player/stream.url.utils";

it("accepts direct HTTP(S) media URLs without requiring a filename extension", () => {
  expect(parseMediaUrl(" https://pool.anison.fm/AniSonFM(320) ")).toBe(
    "https://pool.anison.fm/AniSonFM(320)",
  );
  expect(parseMediaUrl("http://localhost:8000/list.m3u8?token=abc")).toBe(
    "http://localhost:8000/list.m3u8?token=abc",
  );
});

it.each([
  "",
  "not a url",
  "file:///C:/test.mp4",
  "data:text/html,test",
  "ftp://example.com/a",
  "https://user:pass@example.com/a",
  "https://example.com/a\r\nX:1",
  "https://example.com/a b",
  `https://example.com/${"x".repeat(8192)}`,
])("rejects malformed or unsupported media input: %s", (value) => {
  expect(parseMediaUrl(value)).toBeNull();
});
