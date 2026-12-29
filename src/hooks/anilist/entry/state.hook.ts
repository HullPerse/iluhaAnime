import { useId, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useListDraft } from "@/hooks/anilist/list.draft.hook";
import { scoreErrorKey } from "@/lib/anilist/list.entry.utils";
import { parseScoreFormat, validateScoreInput } from "@/lib/anilist/anilist.score.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import type { AniMedia } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { ListEntryDraft } from "@/types/anilist/list.entry";

export function useEntryState({
  anime,
  listEntry,
  scoreFormat,
  isLoggedIn,
}: {
  anime: AniMedia;
  listEntry?: ListEntryDraft;
  scoreFormat?: AnilistScoreFormat | null;
  isLoggedIn: boolean;
}) {
  const { t } = useI18n();
  const format = parseScoreFormat(scoreFormat);
  const {
    editStatus,
    setEditStatus,
    editProgress,
    editScore,
    editNotes,
    setEditNotes,
    editRepeat,
    setEditRepeat,
    editPrivate,
    setEditPrivate,
    editHidden,
    setEditHidden,
    editStarted,
    setEditStarted,
    editCompleted,
    setEditCompleted,
    editCustomLists,
    setEditCustomLists,
    setEditProgress,
    setEditScore,
    flagsTouched,
    setFlagsTouched,
  } = useListDraft(anime.id, listEntry);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string>("");
  const [customListsRequested, setListsRequested] = useState<boolean>(false);
  const { data: customLists } = useAppQuery("slow", {
    queryKey: [...queryKeys.customLists(), anime.media_type],
    queryFn: () => anilistApi.getCustomLists(anime.media_type ?? undefined),
    enabled: isLoggedIn && (listEntry !== undefined || customListsRequested),
    retry: false,
  });

  const scoreCheck = validateScoreInput(editScore, format);
  const scoreInvalid = scoreCheck.error !== null;
  const scoreErrorMessage = t(scoreErrorKey(scoreCheck.error));
  const scoreErrorId = useId();
  const maxEpisodes = (anime.media_type === "MANGA" ? anime.chapters : anime.episodes) ?? 9999;
  const statusMissing = editStatus.trim() === "";

  return {
    t,
    format,
    editStatus,
    editProgress,
    editScore,
    editNotes,
    editRepeat,
    editPrivate,
    editHidden,
    editStarted,
    editCompleted,
    editCustomLists,
    flagsTouched,
    saving,
    setSaving,
    saveError,
    setSaveError,
    customLists,
    setListsRequested,
    scoreCheck,
    scoreInvalid,
    scoreErrorMessage,
    scoreErrorId,
    maxEpisodes,
    statusMissing,
    setEditStatus,
    setEditProgress,
    setEditScore,
    setEditNotes,
    setEditRepeat,
    setEditPrivate,
    setEditHidden,
    setEditStarted,
    setEditCompleted,
    setEditCustomLists,
    setFlagsTouched,
  };
}
