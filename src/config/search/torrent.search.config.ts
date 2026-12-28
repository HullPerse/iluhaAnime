import * as z from "zod/mini";

import { withFallback } from "@/lib/core/persistence/schema.utils";
import type { TorrentLifecycle } from "@/types/torrent/torrent";

const TORRENT_SORTS: readonly ["name", "size", "progress", "speed", "custom"] = [
  "name",
  "size",
  "progress",
  "speed",
  "custom",
];

const TORRENT_DIRS: readonly ["asc", "desc"] = ["asc", "desc"];

const TORRENT_LIFECYCLES = [
  "all",
  "staging",
  "live",
  "paused",
  "seeding",
  "completed",
] satisfies readonly (TorrentLifecycle | "all")[];

export type { TorrentSort, TorrLifecycleFilter } from "@/types/search/torrent.search";

export const torrentSearchSchema = z.object({
  q: withFallback(z.string(), ""),
  sort: withFallback(z.enum(TORRENT_SORTS), "name"),
  dir: withFallback(z.enum(TORRENT_DIRS), "asc"),
  page: withFallback(z.number(), 1),
  lifecycle: withFallback(z.enum(TORRENT_LIFECYCLES), "all"),
});
