import * as z from "zod/mini";

import type { TranslationKey } from "@/types/core/i18n";
import data from "./graph.data.json";

const GraphDataSchema = z.object({
  EDGE_STYLES: z.record(
    z.string(),
    z.object({ color: z.string(), dash: z.string(), width: z.number() }),
  ),
  FILTER_GROUPS: z.record(z.string(), z.array(z.string())),
  FILTER_LABELS: z.record(z.string(), z.string()),
  FORMAT_SHORT: z.record(z.string(), z.string()),
  FRANCHISE_VIEWPORT: z.object({
    initialScale: z.number(),
    maxScale: z.number(),
    minScale: z.number(),
    wheelStep: z.number(),
  }),
  IMG_H: z.number(),
  NODE_BORDER_COLORS: z.record(z.string(), z.string()),
  NODE_H: z.number(),
  NODE_SCALE_TIERS: z.array(z.object({ above: z.number(), scale: z.number() })),
  NODE_W: z.number(),
  RELATION_FILTERS: z.tuple([
    z.literal("SEQUEL"),
    z.literal("PREQUEL"),
    z.literal("SIDE_STORY"),
    z.literal("SPIN_OFF"),
    z.literal("OTHER"),
  ]),
  RELATION_X: z.record(z.string(), z.number()),
});

const parsed = GraphDataSchema.parse(data);

export const NODE_W = parsed.NODE_W;
export const NODE_H = parsed.NODE_H;
export const IMG_H = parsed.IMG_H;

export const NODE_SCALE_TIERS: readonly {
  above: number;
  scale: number;
}[] = parsed.NODE_SCALE_TIERS;

export const FRANCHISE_VIEWPORT: {
  initialScale: number;
  maxScale: number;
  minScale: number;
  wheelStep: number;
} = parsed.FRANCHISE_VIEWPORT;

export const RELATION_FILTERS = parsed.RELATION_FILTERS;

export const FILTER_GROUPS: Record<string, string[]> = parsed.FILTER_GROUPS;

export const EDGE_STYLES: Record<string, { color: string; dash: string; width: number }> =
  parsed.EDGE_STYLES;

export const NODE_BORDER_COLORS: Record<string, string> = parsed.NODE_BORDER_COLORS;

export const FILTER_LABELS = parsed.FILTER_LABELS as Record<string, TranslationKey>;

export const RELATION_X: Record<string, number> = parsed.RELATION_X;

export const FORMAT_SHORT: Record<string, string> = parsed.FORMAT_SHORT;
