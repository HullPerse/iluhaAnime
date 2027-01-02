import { describe, expect, it } from "vite-plus/test";

import { mergeLiteTorrentFiles, sameTorrentFiles } from "@/lib/torrent/file.merge.utils";
import { summarizeTorrentFiles } from "@/lib/torrent/file.summary.utils";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

function file(index: number, overrides: Partial<TorrentFileInfo> = {}): TorrentFileInfo {
  return {
    index,
    name: `file-${index}.mkv`,
    size: 1000,
    progress_bytes: 0,
    completed: false,
    selected: true,
    priority: "normal",
    exists: false,
    on_disk_bytes: 0,
    ...overrides,
  };
}

describe("torrent file lite merge", () => {
  it("preserves full disk fields and reuses unchanged rows", () => {
    const first = file(0, { exists: true, on_disk_bytes: 900, completed: false });
    const second = file(1, { exists: false, on_disk_bytes: 0 });
    const full = [first, second];
    const lite = [
      file(0, { completed: true, progress_bytes: 1000, on_disk_bytes: 0, exists: true }),
      file(1),
    ];

    const merged = mergeLiteTorrentFiles(full, lite);

    expect(merged).not.toBe(full);
    expect(merged?.[0]).toMatchObject({
      completed: true,
      progress_bytes: 1000,
      on_disk_bytes: 900,
      exists: true,
    });
    expect(merged?.[1]).toBe(second);
  });

  it("returns the same array when lite data changes nothing", () => {
    const full = [file(0, { exists: true, completed: true, progress_bytes: 1000 })];
    const lite = [file(0, { exists: true, completed: true, progress_bytes: 1000 })];

    expect(mergeLiteTorrentFiles(full, lite)).toBe(full);
    expect(sameTorrentFiles(full, lite)).toBe(true);
  });

  it("reports a full refetch when the lite file list no longer matches", () => {
    const full = [file(0)];
    const lite = [file(1)];

    expect(mergeLiteTorrentFiles(full, lite)).toBeNull();
  });

  it("summarizes files once per array and resolves the sequential file", () => {
    const files = [
      file(0, { completed: true, exists: false }),
      file(1, { completed: true, exists: true, on_disk_bytes: 200 }),
      file(2, { selected: false }),
    ];
    const first = summarizeTorrentFiles(files, 2, true);
    const second = summarizeTorrentFiles(files, 2, true);

    expect(first).toMatchObject({
      completed: 2,
      missing: 1,
      remaining: 1,
      selectionBytes: 2000,
      selectionOnDisk: 200,
      orderable: false,
    });
    expect(first.sequentialFile).toBe(files[2]);
    expect(second.sequentialFile).toBe(files[2]);
  });
});
