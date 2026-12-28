import { Fragment } from "react";
import type { MangaPersonRole } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";

export function DetailPeople({
  label,
  people,
  keys,
  credit,
  searchLabel,
  onSearch,
}: {
  label: string;
  people: string[];
  keys?: string[];
  credit: MangaPersonRole;
  searchLabel: string;
  onSearch: (value: string, key?: string) => void;
}) {
  const unique = new Map<string, string>();

  for (const [index, person] of people.entries()) {
    const name = person.trim();

    if (name && !unique.has(name)) unique.set(name, keys?.[index] ?? "");
  }

  if (unique.size === 0) return null;

  return (
    <dl className="flex flex-wrap items-center gap-x-2">
      <dt className="text-hint">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-x-1 wrap-anywhere" data-role={credit}>
        {[...unique.entries()].map(([person, key], index) => (
          <Fragment key={person}>
            {index > 0 && <span aria-hidden>,</span>}
            <Button
              variant="bare"
              size="none"
              className="windows95-text text-text cursor-pointer border-0 bg-transparent p-0 text-left leading-tight whitespace-normal hover:underline"
              onClick={() => onSearch(person, key || undefined)}
              hint={searchLabel}
              aria-label={`${searchLabel}: ${person}`}
            >
              {person}
            </Button>
          </Fragment>
        ))}
      </dd>
    </dl>
  );
}
