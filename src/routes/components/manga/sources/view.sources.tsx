import { useQuery } from "@tanstack/react-query";

import { getMangaSources, mangaSources, mangaSourcesKey } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import type { TranslationKey } from "@/types/core/i18n";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { MangaSourceRow } from "@/routes/components/manga/sources/row.sources";
import MangaSourceSettings from "@/routes/components/manga/sources/settings.sources";
import { MangaState } from "@/routes/components/manga/state.manga";

function MangaSources() {
  const { t } = useI18n();
  const sources = useQuery({ queryKey: mangaSourcesKey, queryFn: getMangaSources });
  const { data } = sources;
  const [settingsSource, setSettingsSource] = useState<MangaSource | null>(null);
  const selected = mangaSources.find(({ id }) => id === settingsSource);

  const handleClose = useCallback<() => void>(() => setSettingsSource(null), [setSettingsSource]);

  return (
    <div className="flex flex-col gap-3 text-xs">
      {sources.isPending && <MangaState kind="loading">{t("manga.library.loading")}</MangaState>}
      {sources.isError && (
        <MangaState kind="error">
          {t("manga.sources.loadFailed")}
          <Button onClick={async () => sources.refetch()}>{t("manga.search.retry")}</Button>
        </MangaState>
      )}
      {data && (
        <section className="ui-panel min-w-0" aria-labelledby="manga-sources-catalogues">
          <h2 id="manga-sources-catalogues" className="ui-titlebar">
            {t("manga.sources.catalogues")}
          </h2>
          {(
            [
              {
                label: "manga.sources.manga",
                sources: mangaSources.filter(({ id }) => id !== "ranobelib"),
              },
              {
                label: "manga.sources.novels",
                sources: mangaSources.filter(({ id }) => id === "ranobelib"),
              },
            ] satisfies readonly { label: TranslationKey; sources: typeof mangaSources }[]
          ).map(({ label, sources }) => (
            <div key={label}>
              <h3 className="windows95-text bg-field border-muted border-y px-2 py-1 font-bold">
                {t(label)}
              </h3>
              <ul className="divide-muted flex flex-col divide-y">
                {sources.map((source) => (
                  <MangaSourceRow
                    key={source.id}
                    source={source}
                    onSettings={setSettingsSource}
                    enabled={data.some((row) => row.id === source.id && row.enabled)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {selected && (
        <MangaSourceSettings source={selected.id} name={selected.name} onClose={handleClose} />
      )}
    </div>
  );
}

export default MangaSources;
