import { parseTorrentTags, torrentTagsToFilters } from "@/lib/torrent/torrent.tags.utils";
import type { ParsedSearchQuery, SearchSubmission } from "@/types/search/query";

const QUOTED_OR_WORD_RE = /\S*"[^"]*"\S*|\S+/g;
const FILTER_TAG_KEYS: ReadonlySet<string> = new Set([
  "quality",
  "res",
  "codec",
  "lang",
  "seeds",
  "seeders",
  "size",
  "source",
]);

function unquote(token: string): string {
  if (token.startsWith('"') && token.endsWith('"') && token.length >= 2) {
    return token.slice(1, -1);
  }

  return token;
}

export function parseSearchQuery(query: string): ParsedSearchQuery {
  const { cleanQuery, tags } = parseTorrentTags(query);
  const terms: string[] = [];
  const excluded: string[] = [];
  const tokenRe = new RegExp(QUOTED_OR_WORD_RE.source, "g");
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(cleanQuery)) !== null) {
    const raw = match[0];

    if (raw.startsWith("-") && raw.length > 1 && !raw.startsWith("--")) {
      const value = unquote(raw.slice(1)).trim();

      if (value) excluded.push(value);
      continue;
    }

    const term = unquote(raw).trim();

    if (term) terms.push(term);
  }

  return {
    text: terms.join(" "),
    terms,
    excluded,
    operators: tags,
  };
}

function stripFilterTags(query: string, parsed: ParsedSearchQuery): string {
  const ranges = parsed.operators
    .filter((operator) => FILTER_TAG_KEYS.has(operator.key))
    .map<[number, number]>((operator) => [operator.start, operator.end])
    .sort((a, b) => b[0] - a[0]);

  if (ranges.length === 0) return query.trim();
  let result = query;

  for (const [start, end] of ranges) {
    result = `${result.slice(0, start)} ${result.slice(end)}`;
  }

  return result.replaceAll(/\s+/g, " ").trim();
}

export function buildSearchSubmission(query: string): SearchSubmission {
  const trimmed = query.trim();
  const parsed = parseSearchQuery(trimmed);
  const mapped = torrentTagsToFilters(parsed.operators);
  const displayQuery = stripFilterTags(trimmed, parsed);
  const serverQuery = parsed.text.trim();

  return {
    parsed,
    serverQuery: serverQuery || trimmed,
    displayQuery: displayQuery || trimmed,
    filters: mapped.filters,
    source: mapped.source,
  };
}
