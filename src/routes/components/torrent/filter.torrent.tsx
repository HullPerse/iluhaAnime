import type { ChangeEvent } from "react";
import { useCallback, useMemo, useRef } from "react";
import type { KeyboardEvent } from "react";

import { BackdropLayer } from "@/components/shared/autocomplete/backdrop.autocomplete";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { HighlightToken } from "@/types/core/highlight";

const NO_SEGMENTS: HighlightToken[] = [];

import { firstPrefixMatch } from "@/lib/torrent/filter.utils";

function TorrentNameFilter({
  className,
  names,
  query,
  onQueryChange,
}: {
  className?: string;
  names: readonly string[];
  query: string;
  onQueryChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const backdropRef = useRef<HTMLDivElement>(null);
  const ghost = useMemo<string>(() => firstPrefixMatch(names, query), [names, query]);

  const handleKeyDown = useCallback<(event: KeyboardEvent<HTMLInputElement>) => void>(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (!ghost) return;
      const input = event.currentTarget;
      const caretAtEnd =
        input.selectionStart === query.length && input.selectionEnd === query.length;

      if (event.key === "Tab" && !event.ctrlKey && !event.shiftKey) {
        event.preventDefault();
        onQueryChange(ghost);

        return;
      }

      if (event.key === "ArrowRight" && caretAtEnd) {
        event.preventDefault();
        onQueryChange(ghost);
      }
    },
    [ghost, query, onQueryChange],
  );

  const handleQueryChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((event) => onQueryChange(event.target.value), [onQueryChange]);

  return (
    <div className={className}>
      <div className="relative w-32">
        <div className="bg-field pointer-events-none absolute inset-0 z-(--z-base)" />
        <BackdropLayer
          currentValue={query}
          highlightSegments={NO_SEGMENTS}
          hasHighlight={false}
          ghostSuffix={ghost ? ghost.slice(query.length) : ""}
          backdropRef={backdropRef}
        />
        <Input
          className="relative z-(--z-panel) bg-transparent font-bold"
          value={query}
          placeholder={t("torrent.filter.placeholder")}
          aria-label={t("torrent.filter.placeholder")}
          data-main-search
          onChange={handleQueryChange}
          onKeyDown={handleKeyDown}
        />
      </div>
    </div>
  );
}

export default TorrentNameFilter;
