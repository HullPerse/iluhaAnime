import { Minus, Plus, X } from "lucide-react";
import { useRef, useState } from "react";

import Section from "@/components/shared/section.component";
import Tabs from "@/components/shared/tabs.component";
import { createMatch } from "@hullperse/hp_utils/match";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { EXCLUSIVE_PARTNERS, setExclusiveFilter } from "@/lib/manga/catalog.filters.utils";
import type { ExclusiveFilterKey } from "@/lib/manga/catalog.filters.utils";
import { chipClass } from "@/lib/ui/chip.utils";
import type { MangaCatalogFilters, MangaFilterDefinition } from "@/types/manga/catalog";

const GROUPS: readonly ["genres", "tags"] = ["genres", "tags"];
const getSearchLabel = createMatch<(typeof GROUPS)[number]>().exhaustive({
  genres: "manga.catalog.genre.search",
  tags: "manga.catalog.tag.search",
});

export function MangaContentFilters({
  definitions,
  filters,
  onChange,
}: {
  definitions: MangaFilterDefinition[];
  filters: MangaCatalogFilters;
  onChange: (filters: MangaCatalogFilters) => void;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [activeGroup, setActiveGroup] = useState<(typeof GROUPS)[number]>("genres");
  const [query, setQuery] = useState<string>("");
  const groups = GROUPS.map((id) => {
    const excludeKey = EXCLUSIVE_PARTNERS[id];
    const include = definitions.find((definition) => definition.key === id);
    const exclude = definitions.find((definition) => definition.key === excludeKey);
    const includeOptions = include?.options ?? [];
    const excludeOptions = exclude?.options ?? [];
    const count = (filters[id]?.length ?? 0) + (filters[excludeKey]?.length ?? 0);
    const label =
      include?.label || t(id === "genres" ? "manga.catalog.genres" : "manga.catalog.tags");

    return { id, label: count ? `${label} (${count})` : label, includeOptions, excludeOptions };
  }).filter((group) => group.includeOptions.length > 0 || group.excludeOptions.length > 0);
  const active = groups.find((group) => group.id === activeGroup) ?? groups[0];

  if (!active) return null;

  const excludeKey = EXCLUSIVE_PARTNERS[active.id];
  const included = new Set(filters[active.id] ?? []);
  const excluded = new Set(filters[excludeKey] ?? []);
  const includeIds = new Set(active.includeOptions.map((option) => option.id));
  const excludeIds = new Set(active.excludeOptions.map((option) => option.id));
  const options = new Map(
    [...active.excludeOptions, ...active.includeOptions].map((option) => [option.id, option.label]),
  );
  const needle = query.trim().toLocaleLowerCase();
  const matches = [...options].filter(([, label]) => label.toLocaleLowerCase().includes(needle));
  const searchLabel = t(getSearchLabel(active.id));

  const toggle = (key: ExclusiveFilterKey, id: string) => {
    const selected = filters[key] ?? [];
    const next = selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];

    onChange(setExclusiveFilter(filters, key, next));
  };

  return (
    <Section
      header={groups.length > 1 ? t("manga.catalog.contentFilters") : active.label}
      className="grid gap-1.5"
    >
      {groups.length > 1 && (
        <Tabs
          tabs={groups}
          activeTab={active.id}
          ariaLabel={t("manga.catalog.contentFilters")}
          onChange={(id) => {
            setActiveGroup(id);
            setQuery("");
          }}
        />
      )}
      <Input
        ref={inputRef}
        type="search"
        value={query}
        aria-label={searchLabel}
        placeholder={searchLabel}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />

      <div key={query} className="windows95-border bg-field max-h-32 overflow-y-auto p-0.5">
        {matches.length === 0 && (
          <p role="status" className="windows95-text text-hint px-1 py-1">
            {t("manga.catalog.filter.noMatches")}
          </p>
        )}
        {matches.map(([id, label]) => {
          const checked = included.has(id);
          const indeterminate = excluded.has(id);
          const nextKey =
            indeterminate || (excludeIds.has(id) && (checked || !includeIds.has(id)))
              ? excludeKey
              : active.id;

          return (
            <label
              key={id}
              className="windows95-text hover:bg-surface flex min-w-0 cursor-pointer items-center gap-1.5 px-1 py-0.5"
            >
              <Checkbox
                checked={checked}
                indeterminate={indeterminate}
                aria-label={
                  indeterminate ? t("manga.catalog.filter.excluded", { name: label }) : label
                }
                className="focus-visible:outline-text focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-dotted"
                onChange={() => toggle(nextKey, id)}
              />
              <span className="min-w-0 truncate" title={label}>
                {label}
              </span>
            </label>
          );
        })}
      </div>
      <div className="flex max-h-14 flex-wrap gap-1 overflow-y-auto">
        {(
          [
            { key: active.id, Icon: Plus },
            { key: excludeKey, Icon: Minus },
          ] satisfies readonly { key: ExclusiveFilterKey; Icon: typeof Plus }[]
        ).flatMap(({ key, Icon }) =>
          (filters[key] ?? []).map((id) => {
            const label = options.get(id) ?? id;
            const name = t("manga.catalog.filter.remove", { name: label });

            return (
              <Button
                key={`${key}:${id}`}
                size="none"
                variant="bare"
                className={chipClass}
                aria-label={name}
                title={name}
                onClick={() => {
                  toggle(key, id);
                  inputRef.current?.focus();
                }}
              >
                <Icon aria-hidden className="size-3" />
                {label}
                <X aria-hidden className="size-3" />
              </Button>
            );
          }),
        )}
      </div>
    </Section>
  );
}
