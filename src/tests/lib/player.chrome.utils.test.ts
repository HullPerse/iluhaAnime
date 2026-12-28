import { describe, expect, it } from "vite-plus/test";

import {
  barClass,
  resolveLoadedPause,
  rootClass,
  playerWindowTitle,
  videoSurfaceClass,
} from "@/lib/player/player.chrome.utils";

it("uses current ICY song metadata for network playback and preserves local filename titles", () => {
  const source = {
    path: "https://pool.anison.fm/AniSonFM(320)",
    stream: null,
    parseTitlesPlayer: false,
    network: true,
    mediaTitle: "Anison.FM",
    icyTitle: "Song one",
    t: () => "Player",
  };
  expect(playerWindowTitle(source)).toBe("Song one");
  expect(playerWindowTitle({ ...source, icyTitle: "Song two" })).toBe("Song two");
  expect(playerWindowTitle({ ...source, icyTitle: "" })).toBe("Anison.FM");
  expect(playerWindowTitle({ ...source, network: false, path: "C:/episode.mkv" })).toBe(
    "episode.mkv",
  );
});

describe("videoSurfaceClass", () => {
  it("keeps the WebView transparent when video is present or tracks are still loading", () => {
    expect(videoSurfaceClass([{ type: "video" }, { type: "audio" }], true)).not.toContain(
      "bg-black",
    );
    expect(videoSurfaceClass([{ type: "audio" }], false)).not.toContain("bg-black");
    expect(videoSurfaceClass([], true)).not.toContain("bg-black");
  });

  it("paints the media area black for a confirmed audio-only file", () => {
    expect(videoSurfaceClass([{ type: "audio" }], true)).toContain("bg-black");
  });
});

describe("rootClass", () => {
  it("keeps the base frame for a playable file", () => {
    const value = rootClass({ hasFile: true, failed: false, cursorHidden: false });
    expect(value).toContain("relative flex h-screen w-screen flex-col overflow-hidden");
    expect(value).not.toContain("bg-black");
  });

  it("paints the frame black when there is no file", () => {
    expect(rootClass({ hasFile: false, failed: false, cursorHidden: false })).toContain("bg-black");
  });

  it("paints the frame black after a failure", () => {
    expect(rootClass({ hasFile: true, failed: true, cursorHidden: false })).toContain("bg-black");
  });

  it("adds the cursor class only while the cursor is hidden", () => {
    expect(rootClass({ hasFile: true, failed: false, cursorHidden: true })).toContain(
      "player-cursor-hidden",
    );
    expect(rootClass({ hasFile: true, failed: false, cursorHidden: false })).not.toContain(
      "player-cursor-hidden",
    );
  });
});

describe("resolveLoadedPause", () => {
  const automatic = {
    reload: null,
    transition: null,
    previousFile: "01.mkv",
    loaded: "02.mkv",
    pauseNextEpisode: false,
  };

  it("keeps the first open of a file or queue paused", () => {
    expect(resolveLoadedPause({ ...automatic, previousFile: null })).toBe(true);
  });

  it("follows pauseNextEpisode on an automatic episode switch", () => {
    expect(resolveLoadedPause({ ...automatic, pauseNextEpisode: true })).toBe(true);
    expect(resolveLoadedPause(automatic)).toBe(false);
  });

  it("keeps a manual switch at its own state instead of the saved preference", () => {
    expect(
      resolveLoadedPause({
        ...automatic,
        pauseNextEpisode: true,
        transition: { paused: false },
      }),
    ).toBe(false);
    expect(
      resolveLoadedPause({
        ...automatic,
        pauseNextEpisode: false,
        transition: { paused: true },
      }),
    ).toBe(true);
  });

  it("keeps a repeated file paused unless the user asked for it directly", () => {
    expect(resolveLoadedPause({ ...automatic, previousFile: "01.mkv", loaded: "01.mkv" })).toBe(
      true,
    );
    expect(
      resolveLoadedPause({
        ...automatic,
        previousFile: "01.mkv",
        loaded: "01.mkv",
        transition: { paused: false },
      }),
    ).toBe(false);
  });

  it("prefers the decoder reload state over every other signal", () => {
    expect(
      resolveLoadedPause({
        ...automatic,
        pauseNextEpisode: true,
        transition: { paused: true },
        reload: { position: 30, paused: false },
      }),
    ).toBe(false);
    expect(
      resolveLoadedPause({
        ...automatic,
        pauseNextEpisode: false,
        transition: { paused: false },
        reload: { position: 30, paused: true },
      }),
    ).toBe(true);
  });
});

describe("barClass", () => {
  it("keeps a static bar outside immersive mode", () => {
    expect(barClass({ position: "top", immersive: false, hidden: true })).toBe(
      "z-(--z-sticky) shrink-0 bg-primary",
    );
  });

  it("docks an immersive bar to the requested edge", () => {
    expect(barClass({ position: "top", immersive: true, hidden: false })).toContain("top-0");
    expect(barClass({ position: "bottom", immersive: true, hidden: false })).toContain("bottom-0");
  });

  it("fades only an immersive bar when hidden", () => {
    expect(barClass({ position: "bottom", immersive: true, hidden: true })).toContain(
      "pointer-events-none opacity-0",
    );
    expect(barClass({ position: "bottom", immersive: false, hidden: true })).not.toContain(
      "opacity-0",
    );
  });
});
