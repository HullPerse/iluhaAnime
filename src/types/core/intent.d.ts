import type { CompareOp } from "@/types/search/search";

export type FilterToken = { key: string; op: CompareOp; value: string };
