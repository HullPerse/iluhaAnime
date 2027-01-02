import { describe, expect, it } from "vite-plus/test";

import {
  FileEntryListSchema,
  FolderScanListSchema,
  SidecarTracksSchema,
} from "@/schemas/file.index.schema";
import { AudioDeviceListSchema, WatchStateSchema } from "@/schemas/player.schema";

describe("player and file-index schemas", () => {
  it("accepts file entries and rejects a missing size", () => {
    expect(FileEntryListSchema.safeParse([{ path: "a.mkv", name: "a", size: 1 }]).success).toBe(
      true,
    );
    expect(FileEntryListSchema.safeParse([{ path: "a.mkv", name: "a" }]).success).toBe(false);
  });

  it("validates folder scans", () => {
    expect(
      FolderScanListSchema.safeParse([
        { path: "D:/anime", entries: [{ path: "a.mkv", name: "a", size: 1 }], skipped: 0 },
      ]).success,
    ).toBe(true);
  });

  it("validates sidecar track kinds", () => {
    expect(SidecarTracksSchema.safeParse([{ path: "a.ass", name: "a", kind: "sub" }]).success).toBe(
      true,
    );
    expect(
      SidecarTracksSchema.safeParse([{ path: "a.ass", name: "a", kind: "video" }]).success,
    ).toBe(false);
  });

  it("accepts a missing watch state or a complete one", () => {
    expect(WatchStateSchema.safeParse(null).success).toBe(true);
    expect(WatchStateSchema.safeParse({ position: 1, duration: 2, updatedAt: 3 }).success).toBe(
      true,
    );
    expect(WatchStateSchema.safeParse({ position: 1, duration: 2 }).success).toBe(false);
  });

  it("validates native audio-device metadata", () => {
    expect(
      AudioDeviceListSchema.safeParse([{ name: "auto", description: "Default" }]).success,
    ).toBe(true);
    expect(AudioDeviceListSchema.safeParse([{ description: "Default" }]).success).toBe(false);
  });
});
