import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Filter, Link, Search, X } from "lucide-react";

import { InlineAutocompleteInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { AUTOCOMPLETE_HISTORY_LIMIT } from "@/config/search/autocomplete.config";
import { useI18n } from "@/hooks/i18n.hook";
import { showError, showInfo, showWarning } from "@/lib/core/ui/notification.utils";
import { activeCatalogFilterCount } from "@/lib/manga/catalogFilters.utils";
import { buildMangaCatalogLink } from "@/lib/manga/catalogLink.utils";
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
import type { MangaCatalogCapabilities } from "@/types/manga/catalog";

export function MangaCatalogToolbar({
  sources,
  capabilities,
  onSourceChange,
  onFiltersOpen,
}: {
  sources: readonly { id: MangaSource; name: string }[];
  capabilities: MangaCatalogCapabilities | undefined;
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
  const activeFilters = activeCatalogFilterCount(filters);

  const submit = (value: string) => {
    const title = value.trim();

    if (title) {
      mangaSearchHistory.set(
        [
          title,
          ...history.filter((entry) => entry.toLocaleLowerCase() !== title.toLocaleLowerCase()),
        ].slice(0, AUTOCOMPLETE_HISTORY_LIMIT)
      );
    }

    mangaCatalogQuery.set(title);
    mangaCatalogPage.set(1);
  };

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

  return (
    <div className="ui-toolbar ui-panel w-full flex-row">
      <Select<MangaSource>
        className="w-28"
        value={source}
        label={t("manga.sources")}
        onChange={onSourceChange}
        options={sources.map((entry) => ({ value: entry.id, label: entry.name }))}
      />
      <InlineAutocompleteInput
        value={draft}
        placeholder={t("manga.catalog.query")}
        aria-label={t("manga.catalog.query")}
        className="h-9 font-bold"
        suggestions={[]}
        history={history}
        onChange={(event) => mangaCatalogDraft.set(event.currentTarget.value)}
        onKeyDown={enterSubmit(() => submit(draft))}
        onSelectSuggestion={submit}
        onRemoveHistory={(entry) =>
          mangaSearchHistory.set(history.filter((item) => item !== entry))
        }
      />
      <Button
        size="icon"
        hint={t("manga.catalog.query")}
        aria-label={t("manga.catalog.query")}
        onClick={() => submit(draft)}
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
