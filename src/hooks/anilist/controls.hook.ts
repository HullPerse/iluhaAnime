import type { ChangeEvent } from "react";
import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useEntryState } from "@/hooks/anilist/entry/state.hook";
import { buildSaveValues, datesInvalid } from "@/lib/anilist/list.entry.utils";
import { saveEntry } from "@/lib/anilist/entry/save.utils";
import type { AniMedia } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { AnilistControlsProps } from "@/types/anilist/controls/detail";
import type { ListEntryDraft } from "@/types/anilist/list.entry";

function useAnilistControls({
  statusMissing,
  scoreInvalid,
  setSaveError,
  scoreErrorMessage,
  editStarted,
  editCompleted,
  t,
  editStatus,
  editProgress,
  maxEpisodes,
  scoreCheck,
  editNotes,
  editRepeat,
  editPrivate,
  editHidden,
  flagsTouched,
  editCustomLists,
  listEntry,
  setSaving,
  queryClient,
  anime,
  customLists,
  onSaved,
  onClose,
  setListsRequested,
  setEditStatus,
  setEditProgress,
  setEditRepeat,
  setEditScore,
  setEditNotes,
  setEditStarted,
  setEditCompleted,
  setEditPrivate,
  setFlagsTouched,
}: AnilistControlsProps) {
  const handleSave = async () => {
    if (statusMissing) return;

    if (scoreInvalid) {
      setSaveError(scoreErrorMessage);

      return;
    }

    if (datesInvalid(editStarted, editCompleted)) {
      setSaveError(t("anilist.controls.date.invalid"));

      return;
    }

    const values = buildSaveValues({
      status: editStatus,
      progressInput: editProgress,
      maxEpisodes,
      score: scoreCheck.value ?? 0,
      notesInput: editNotes,
      repeatInput: editRepeat,
      isPrivate: editPrivate,
      hidden: editHidden,
      flagsTouched,
      startedInput: editStarted,
      completedInput: editCompleted,
      customLists: editCustomLists,
      listEntry,
    });
    setSaving(true);
    setSaveError("");
    await saveEntry({
      queryClient,
      anime,
      values,
      customLists,
      setSaveError,
      t,
      onSaved,
      onClose,
    }).finally(() => {
      setSaving(false);
    });
  };

  const handleChange = useCallback<(v: string) => void>(
    (v) => {
      setListsRequested(true);
      setEditStatus(v);
    },
    [setListsRequested, setEditStatus],
  );
  const handleSetEditProgress = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setEditProgress(e.target.value), [setEditProgress]);
  const handleSetEditRepeat = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setEditRepeat(e.target.value), [setEditRepeat]);
  const handleSetEditScore = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setEditScore(e.target.value), [setEditScore]);
  const handleSelectChange = useCallback<(v: string) => void>(
    (v) => setEditScore(v),
    [setEditScore],
  );
  const handleSetEditNotes = useCallback<
    (e: ChangeEvent<HTMLTextAreaElement, HTMLTextAreaElement>) => void
  >((e) => setEditNotes(e.target.value), [setEditNotes]);
  const handleSetEditStarted = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setEditStarted(e.target.value), [setEditStarted]);
  const handleInputChange = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setEditCompleted(e.target.value), [setEditCompleted]);
  const handleCheckboxChange = useCallback<(checked: boolean) => void>(
    (checked) => {
      setEditPrivate(checked);
      setFlagsTouched(true);
    },
    [setEditPrivate, setFlagsTouched],
  );

  return {
    handleSave,
    handleChange,
    handleSetEditProgress,
    handleSetEditRepeat,
    handleSetEditScore,
    handleSelectChange,
    handleSetEditNotes,
    handleSetEditStarted,
    handleInputChange,
    handleCheckboxChange,
  };
}

export function useAnilistForm({
  anime,
  listEntry,
  scoreFormat,
  isLoggedIn,
  onSaved,
  onClose,
}: {
  anime: AniMedia;
  listEntry?: ListEntryDraft;
  scoreFormat?: AnilistScoreFormat | null;
  isLoggedIn: boolean;
  onSaved?: () => void;
  onClose?: () => void;
}) {
  const queryClient = useQueryClient();
  const state = useEntryState({ anime, listEntry, scoreFormat, isLoggedIn });
  const handlers = useAnilistControls({
    ...state,
    queryClient,
    anime,
    listEntry,
    onSaved,
    onClose,
  });

  return {
    ...state,
    ...handlers,
    selectedCustomLists: new Set(state.editCustomLists),
  };
}
