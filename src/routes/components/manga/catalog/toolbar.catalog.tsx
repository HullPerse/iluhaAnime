import type { SearchSuggestion } from "@/types/search/search";
import type { ChangeEvent } from "react";
import { useCallback } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Filter, Link, Search, X } from "lucide-react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { AUTOCOMPLETE_HISTORY_LIMIT } from "@/config/search/autocomplete.config";
import { useI18n } from "@/hooks/i18n.hook";
import { showError, showInfo, showWarning } from "@/lib/core/ui/notification.utils";
import { activeCatalogCnt } from "@/lib/manga/catalog.filters.utils";
import { buildMangaCatalogLink } from "@/lib/manga/catalog.link.utils";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import {
  mangaCatalogDraft,
  mangaCatalogFilters,
  mangaCatalogPage,
  mangaCatalogQuery,
  mangaCatalogSource,
  mangaSearchHistory,
} from "@/store/manga.store";
import type { MangaSource } from "@/api/manga.api";
import type { MangaCatalogCaps } from "@/types/manga/catalog";

const suggestionsValue: SearchSuggestion[] | undefined = [];
const handleSet: (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void = (event) =>
  mangaCatalogDraft.set(event.currentTarget.value);

export function MangaCatalogToolbar({
  sources,
  capabilities,
  onSourceChange,
  onFiltersOpen,
}: {
  sources: readonly { id: MangaSource; name: string }[];
  capabilities: MangaCatalogCaps | undefined;
  onSourceChange: (id: MangaSource) => void;
  onFiltersOpen: () => void;
}) {
  const { t } = useI18n();
  const source = useCell(mangaCatalogSource);
  const draft = useCell(mangaCatalogDraft);
  const query = useCell(mangaCatalogQuery);
  const page = useCell(mangaCatalogPage);
  const filters = useCell(mangaCatalogFilters);
  const history = useCell(mangaSearchHistory);
  const activeFilters = activeCatalogCnt(filters);

  const handleSubmitQuery = useCallback<(value: string) => void>(
    (value: string) => {
      const title = value.trim();

      if (title) {
        mangaSearchHistory.set(
          [
            title,
            ...history.filter((entry) => entry.toLocaleLowerCase() !== title.toLocaleLowerCase()),
          ].slice(0, AUTOCOMPLETE_HISTORY_LIMIT),
        );
      }

      mangaCatalogQuery.set(title);
      mangaCatalogPage.set(1);
    },
    [history],
  );

  const clear = () => {
    mangaCatalogDraft.set("");
    mangaCatalogQuery.set("");
    mangaCatalogPage.set(1);
  };

  const copyLink = async () => {
    const link = buildMangaCatalogLink({ source, query, page, filters });

    if (!link) {
      showWarning(t("manga.catalog.linkTooLong"));

      return;
    }

    const [, error] = await attempt(writeText(link));

    if (error !== null) {
      reportBackgroundError("manga.catalog.copy-link", error);
      showError(t("common.error"), t("manga.catalog.copyFailed"));

      return;
    }

    showInfo(t("manga.catalog.linkCopied"));
  };

  const handleRemoveHistory = useCallback<(entry: string) => void>(
    (entry) => mangaSearchHistory.set(history.filter((item) => item !== entry)),
    [history],
  );
  const handleSubmit = useCallback<() => void>(
    () => handleSubmitQuery(draft),
    [handleSubmitQuery, draft],
  );

  return (
    <div className="ui-toolbar ui-panel w-full flex-row">
      <Select<MangaSource>
        className="w-28"
        value={source}
        label={t("manga.sources")}
        onChange={onSourceChange}
        options={sources.map((entry) => ({ value: entry.id, label: entry.name }))}
      />
      <InlineAutoInput
        value={draft}
        placeholder={t("manga.catalog.query")}
        aria-label={t("manga.catalog.query")}
        className="h-9 font-bold"
        suggestions={suggestionsValue}
        history={history}
        onChange={handleSet}
        onKeyDown={enterSubmit(() => handleSubmitQuery(draft))}
        onSelectSuggestion={handleSubmitQuery}
        onRemoveHistory={handleRemoveHistory}
      />
      <Button
        size="icon"
        hint={t("manga.catalog.query")}
        aria-label={t("manga.catalog.query")}
        onClick={handleSubmit}
        disabled={draft.trim().length === 0}
      >
        <Search className="size-4" />
      </Button>
      <Button
        size="icon"
        hint={t("manga.catalog.clear")}
        aria-label={t("manga.catalog.clear")}
        onClick={clear}
        disabled={draft.length === 0 && query.length === 0 && page === 1}
      >
        <X className="size-4" />
      </Button>
      {capabilities && (
        <>
          <span className="ui-toolbar-separator" aria-hidden />
          <Button
            size="icon"
            className="relative"
            hint={t("manga.catalog.filters")}
            aria-label={t("manga.catalog.filters")}
            onClick={onFiltersOpen}
          >
            <Filter className="size-4" />
            {activeFilters > 0 && (
              <span className="bg-secondary text-title-text absolute -top-1 -right-1 flex size-3 items-center justify-center text-xs">
                {activeFilters}
              </span>
            )}
          </Button>
        </>
      )}
      <Button
        size="icon"
        hint={t("manga.catalog.copyLink")}
        aria-label={t("manga.catalog.copyLink")}
        disabled={!sources.some((entry) => entry.id === source)}
        onClick={copyLink}
      >
        <Link className="size-4" />
      </Button>
    </div>
  );
}
