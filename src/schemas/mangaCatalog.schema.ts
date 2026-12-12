import * as z from "zod/mini";

import { mangaSources } from "@/config/manga/sources.config";

export const mangaCatalogSourceSchema = z.enum(mangaSources.map((source) => source.id));

const filterId = z.string().check(z.regex(/^[A-Za-z0-9_+ -]{1,64}$/));
const selectedValues = z.optional(z.array(filterId).check(z.maxLength(64)));
const year = z.optional(z.int().check(z.gte(1900), z.lte(2100)));
const chapters = z.optional(z.int().check(z.gte(0), z.lte(100_000)));
const rating = z.optional(z.number().check(z.gte(0), z.lte(10)));

export const mangaCatalogFilterSchema = z.strictObject({
  sortBy: z.optional(filterId),
  sortType: z.optional(z.enum(["asc", "desc"])),
  types: selectedValues,
  statuses: selectedValues,
  scanlateStatus: selectedValues,
  genres: selectedValues,
  genresExclude: selectedValues,
  tags: selectedValues,
  tagsExclude: selectedValues,
  demographics: selectedValues,
  contentRatings: selectedValues,
  translatedLanguages: selectedValues,
  countries: selectedValues,
  formats: selectedValues,
  yearMin: year,
  yearMax: year,
  chaptersMin: chapters,
  chaptersMax: chapters,
  ratingMin: rating,
  ratingMax: rating,
});

export const mangaCatalogPreferencesSchema = z.partialRecord(
  mangaCatalogSourceSchema,
  mangaCatalogFilterSchema
);

export const mangaCatalogLinkSchema = z.strictObject({
  source: mangaCatalogSourceSchema,
  query: z.string().check(z.refine((value) => new TextEncoder().encode(value).length <= 512)),
  page: z.int().check(z.gte(1), z.lte(1000)),
  filters: mangaCatalogFilterSchema,
});
