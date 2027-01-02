import { useMutation, useQueryClient } from "@tanstack/react-query";

import { mangaLibraryKey, UNASSIGNED_STATUS } from "@/api/manga.api";
import type { MangaHit, MangaSource } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import {
  useMangaLibraryEntry,
  useMangaLibraryError,
  useMangaLibraryReady,
  useMangaStatuses,
} from "@/hooks/manga/index.context";
import { applyLibraryChange } from "@/lib/manga/library.change.utils";
import { LibraryFavourite } from "@/routes/components/manga/detail/favourite.detail";
import { patchSettings } from "@/store/settings.store";

import type { LibraryChange } from "@/types/manga/library";

function SaveManga({
  source,
  hit,
  unread,
}: {
  source: MangaSource;
  hit: MangaHit;
  unread: number;
}) {
  const { t } = useI18n();
  const client = useQueryClient();
  const item = useMangaLibraryEntry(source, hit.id);
  const statuses = useMangaStatuses();
  const ready = useMangaLibraryReady();
  const libraryError = useMangaLibraryError();
  const change = useMutation({
    scope: { id: `manga-library:${source}:${hit.id}` },
    mutationFn: (action: LibraryChange) =>
      applyLibraryChange(action, { source, hit, unread }, item?.id),
    onSuccess: async (result, action) => {
      if (result?.kind === "duplicate") return;

      if (result?.kind === "saved" && action.kind === "status") {
        patchSettings({ mangaLastStatus: action.status });
      }

      await client.invalidateQueries({ queryKey: mangaLibraryKey });
    },
  });

  const currentStatus = item?.status ?? "";
  const assignable = statuses.filter(({ id }) => id !== UNASSIGNED_STATUS || currentStatus === id);
  const duplicate = change.data?.kind === "duplicate" ? change.data.item : null;
  const requestedStatus = change.variables?.kind === "status" ? change.variables.status : null;

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1">
        <Select
          className="min-w-0 flex-1"
          label={t("manga.library.status")}
          value={currentStatus}
          options={[
            { value: "", label: "-" },
            ...assignable.map(({ id, label }) => ({ value: id, label })),
          ]}
          disabled={!ready || change.isPending}
          onChange={(status) => {
            if (status === currentStatus || status === UNASSIGNED_STATUS) return;
            change.mutate({ kind: "status", status });
          }}
        />
        <LibraryFavourite
          item={item}
          pendingFavourite={
            change.isPending && change.variables.kind === "favourite"
              ? change.variables.favourite
              : undefined
          }
          disabled={change.isPending}
          onToggle={(id, favourite) => change.mutate({ kind: "favourite", id, favourite })}
        />
      </div>
      {(change.error || libraryError) && (
        <p role="alert" className="text-destructive windows95-text">
          {t("manga.library.failed")}
        </p>
      )}
      {duplicate && requestedStatus && (
        <div className="windows95-border bg-field windows95-text grid gap-1 p-1">
          <p>{t("manga.library.duplicate")}</p>
          <p className="truncate font-bold" title={duplicate.title}>
            {duplicate.title}
          </p>
          <Button
            onClick={() =>
              change.mutate({ kind: "status", status: requestedStatus, allowDuplicate: true })
            }
          >
            {t("manga.library.keepCopy")}
          </Button>
          <Button onClick={() => change.reset()}>{t("common.cancel")}</Button>
        </div>
      )}
    </div>
  );
}

export default SaveManga;
