import { describe, expect, it } from "vite-plus/test";

import { canQueueDrop } from "@/lib/torrent/torrent.queue.drag.utils";
import { queueApplyDrop, queueBlockOf, queueBlocks } from "@/lib/torrent/torrent.queue.utils";
import type { TorrentFileInfo } from "@/types/torrent/torrent";
import type { QueueDragTarget, QueueRowEntry } from "@/types/torrent/torrent.queue";

function file(index: number, name: string): TorrentFileInfo {
  return {
    index,
    name,
    size: 100,
    progress_bytes: 0,
    completed: false,
    selected: true,
    priority: "normal",
    exists: true,
  };
}

function fixture() {
  const files = [
    file(0, "A/zero.mkv"),
    file(1, "A/one.mkv"),
    file(2, "B/two.mkv"),
    file(3, "B/three.mkv"),
    file(4, "C/four.mkv"),
    file(5, "C/five.mkv"),
  ];
  const byIndex = new Map(files.map((entry) => [entry.index, entry]));
  const rows = files.map((entry) => entry.index);
  const blocks = queueBlocks(rows, byIndex);
  const rowBlocks = new Map<number, QueueRowEntry>();

  for (const block of blocks) {
    for (let at = block.start; at <= block.end; at++) {
      const index = rows[at];

      if (index !== undefined) rowBlocks.set(index, { block, at });
    }
  }

  return { blocks, byIndex, rowBlocks, rows };
}

describe("torrent queue block lookup", () => {
  it("matches the full block scan for file and folder targets", () => {
    const { blocks, byIndex, rows } = fixture();
    const targets: QueueDragTarget[] = [
      { kind: "file", index: 0 },
      { kind: "file", index: 1 },
      { kind: "file", index: 3 },
      { kind: "file", index: 5 },
      { kind: "folder", first: 0 },
      { kind: "folder", first: 2 },
      { kind: "folder", first: 4 },
    ];

    for (const target of targets) {
      const block = queueBlockOf(rows, byIndex, target);
      const expected = blocks.find((entry) =>
        target.kind === "file"
          ? entry.start <= target.index && target.index <= entry.end
          : entry.first === target.first,
      );

      expect(block).toEqual(expected ?? null);
    }
    expect(queueBlockOf(rows, byIndex, { kind: "file", index: 99 })).toBeNull();
  });

  it("still treats a missing row between equal directories as part of one block", () => {
    const byIndex = new Map([
      [0, file(0, "A/zero.mkv")],
      [2, file(2, "A/two.mkv")],
    ]);
    const rows = [0, 99, 2];
    const blocks = queueBlocks(rows, byIndex);

    expect(blocks).toEqual([{ dir: "A", first: 0, start: 0, end: 2 }]);
    expect(queueBlockOf(rows, byIndex, { kind: "file", index: 99 })).toEqual(blocks[0]);
  });

  it("accepts the prebuilt row block map without changing drop rules", () => {
    const { byIndex, rowBlocks, rows } = fixture();
    const targets: QueueDragTarget[] = [
      { kind: "file", index: 0 },
      { kind: "file", index: 1 },
      { kind: "file", index: 2 },
      { kind: "folder", first: 0 },
      { kind: "folder", first: 2 },
    ];
    for (const active of targets) {
      for (const over of targets) {
        const baseline = canQueueDrop(rows, byIndex, active, over);
        const indexed = canQueueDrop(rows, byIndex, active, over, rowBlocks);

        expect(indexed).toBe(baseline);
      }
    }

    expect(canQueueDrop(rows, byIndex, targets[0], targets[1])).toBe(true);
    expect(canQueueDrop(rows, byIndex, targets[0], targets[2])).toBe(false);
    expect(canQueueDrop(rows, byIndex, targets[0], targets[3])).toBe(false);
    expect(canQueueDrop(rows, byIndex, targets[3], targets[2])).toBe(true);
    expect(canQueueDrop(rows, byIndex, targets[3], targets[4])).toBe(true);
    expect(canQueueDrop(rows, byIndex, targets[3], targets[3])).toBe(false);
  });

  it("moves folder blocks while preserving file order inside each block", () => {
    const { byIndex, rows } = fixture();
    const moved = queueApplyDrop(
      rows,
      byIndex,
      { kind: "folder", first: 0 },
      { kind: "folder", first: 4 },
      "after",
    );

    expect(moved).toEqual([2, 3, 4, 5, 0, 1]);
    expect(queueBlocks(moved, byIndex).map((block) => block.dir)).toEqual(["B", "C", "A"]);
  });
});
