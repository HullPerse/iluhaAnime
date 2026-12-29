import type { Dispatch, SetStateAction } from "react";
import type { QueryClient } from "@tanstack/react-query";

import { attempt } from "@hullperse/hp_utils/attempt";
import { isError } from "@hullperse/hp_utils/is";
import { anilistApi } from "@/api/anilist.api";
import type { useI18n } from "@/hooks/i18n.hook";
import {
  insertListEntry,
  patchListEntry,
  readListStatus,
  reconcileSavedEntry,
} from "@/lib/anilist/list.entry.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { markOwnStatus } from "@/store/anilist.store";
import type { AniMedia, AnilistRouteData } from "@/types/anilist/anilist";
import type { ListEntryDraft } from "@/types/anilist/list.entry";

export async function saveEntry({
  queryClient,
  anime,
  values,
  customLists,
  setSaveError,
  t,
  onSaved,
  onClose,
}: {
  queryClient: QueryClient;
  anime: AniMedia;
  values: ListEntryDraft;
  customLists: string[] | undefined;
  setSaveError: Dispatch<SetStateAction<string>>;
  t: ReturnType<typeof useI18n>["t"];
  onSaved: (() => void) | undefined;
  onClose: (() => void) | undefined;
}): Promise<void> {
  const previousStatus = readListStatus(queryClient, anime.id);
  const previous = queryClient.getQueryData<AnilistRouteData>(queryKeys.anilistData());

  if (previousStatus !== null) {
    patchListEntry(queryClient, anime.id, values);
  } else {
    insertListEntry(queryClient, anime, values);
  }

  const [saved, error] = await attempt(
    anilistApi.saveEntry({
      mediaType: anime.media_type ?? undefined,
      mediaId: anime.id,
      status: values.list_status,
      progress: values.progress,
      score: values.score,
      notes: values.notes,
      repeat: values.repeat,
      private: values.private,
      hiddenFromStatusLists: values.hidden_from_status_lists,
      startedAt: values.started_at,
      completedAt: values.completed_at,
      customLists: (customLists ?? []).length > 0 ? values.custom_lists : undefined,
    }),
  );

  if (error) {
    if (previous !== undefined) queryClient.setQueryData(queryKeys.anilistData(), previous);
    const message = isError(error) ? error.message : String(error);
    const reason = message.length > 300 ? `${message.slice(0, 300)}...` : message;
    setSaveError(t("anilist.controls.save.error.detail", { error: reason }));

    return;
  }

  queryClient.invalidateQueries({ queryKey: queryKeys.cardsShellScope() });
  queryClient.invalidateQueries({ queryKey: queryKeys.cardsPacksScope() });
  const reconciled = reconcileSavedEntry(queryClient, anime.id, previousStatus, values, saved);
  markOwnStatus(anime.id, reconciled.status);

  if (reconciled.bucketChanged) onSaved?.();
  onClose?.();
}
