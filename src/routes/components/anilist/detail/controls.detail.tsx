import type { ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useId, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { Input } from "@/components/ui/input.component";
import Select from "@/components/ui/select.component";
import { listStatusOptions } from "@/config/system/labels.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useListDraft } from "@/hooks/anilist/list.draft.hook";
import {
  buildSaveValues,
  datesInvalid,
  insertListEntry,
  patchListEntry,
  readListStatus,
  reconcileSavedEntry,
  scoreErrorKey,
} from "@/lib/anilist/list.entry.utils";
import { DeleteListEntryButton } from "@/routes/components/anilist/detail/controls/delete.list.entry.button.controls";
import {
  numericInputStep,
  parseScoreFormat,
  scoreFormatSuffix,
  scoreOptions,
  usesNumericInput,
  validateScoreInput,
} from "@/lib/anilist/anilist.score.utils";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { isError } from "@hullperse/hp_utils/is";
import { markOwnStatus } from "@/store/anilist.store";
import type { AniMedia, AnilistRouteData } from "@/types/anilist/anilist";
import type { ListEntryDraft } from "@/types/anilist/list.entry";

function AniListActionControls({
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
  const { t } = useI18n();
  const queryClient = useQueryClient();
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

  const {
    handleSave,
    handleChange,
    handleSetEditProgress,
    handleSetEditRepeat,
    handleSetEditScore,
  } = useLogicPart1({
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
  });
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
  const selectedCustomLists = new Set(editCustomLists);

  return (
    <div className="windows95-border">
      <renderParts.part3 listEntry={listEntry} t={t} />
      <renderParts.part4
        t={t}
        editStatus={editStatus}
        handleChange={handleChange}
        listEntry={listEntry}
        statusMissing={statusMissing}
        anime={anime}
        editProgress={editProgress}
        handleSetEditProgress={handleSetEditProgress}
        editRepeat={editRepeat}
        handleSetEditRepeat={handleSetEditRepeat}
        format={format}
        editScore={editScore}
        handleSetEditScore={handleSetEditScore}
        scoreInvalid={scoreInvalid}
        scoreErrorId={scoreErrorId}
        handleSelectChange={handleSelectChange}
        scoreErrorMessage={scoreErrorMessage}
        editNotes={editNotes}
        handleSetEditNotes={handleSetEditNotes}
        editStarted={editStarted}
        handleSetEditStarted={handleSetEditStarted}
        editCompleted={editCompleted}
        handleInputChange={handleInputChange}
        editPrivate={editPrivate}
        handleCheckboxChange={handleCheckboxChange}
        editHidden={editHidden}
        setEditHidden={setEditHidden}
        setFlagsTouched={setFlagsTouched}
        customLists={customLists}
        selectedCustomLists={selectedCustomLists}
        setEditCustomLists={setEditCustomLists}
        saveError={saveError}
        saving={saving}
        onSaved={onSaved}
        onClose={onClose}
        setSaveError={setSaveError}
        handleSave={handleSave}
      />
    </div>
  );
}

export default AniListActionControls;

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
  t,
  editStatus,
  handleChange,
  listEntry,
  statusMissing,
  anime,
  editProgress,
  handleSetEditProgress,
  editRepeat,
  handleSetEditRepeat,
  format,
  editScore,
  handleSetEditScore,
  scoreInvalid,
  scoreErrorId,
  handleSelectChange,
  scoreErrorMessage,
  editNotes,
  handleSetEditNotes,
}: {
  t: ReturnType<typeof useI18n>["t"];
  editStatus: string;
  handleChange: (v: string) => void;
  listEntry: import("@/types/anilist/list.entry").ListEntryDraft | undefined;
  statusMissing: boolean;
  anime: import("@/types/anilist/anilist").AniMedia;
  editProgress: string;
  handleSetEditProgress: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editRepeat: string;
  handleSetEditRepeat: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  format: import("@/types/anilist/anilist.score").AnilistScoreFormat;
  editScore: string;
  handleSetEditScore: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  scoreInvalid: boolean;
  scoreErrorId: string;
  handleSelectChange: (v: string) => void;
  scoreErrorMessage: string;
  editNotes: string;
  handleSetEditNotes: (e: React.ChangeEvent<HTMLTextAreaElement, HTMLTextAreaElement>) => void;
}) {
  return (
    <>
      <div className="windows95-text flex flex-row items-center gap-2">
        <span className="w-20 shrink-0">{t("anilist.controls.status")}</span>
        <Select
          className="flex-1"
          label={t("anilist.controls.status")}
          value={editStatus}
          onChange={handleChange}
          options={[
            ...(listEntry === undefined ? [{ value: "", label: "-" }] : []),
            ...listStatusOptions.map((o) => ({ ...o, label: t(o.label) })),
          ]}
        />
      </div>
      {statusMissing && (
        <span className="windows95-text text-hint text-xs">
          {t("anilist.controls.status.required")}
        </span>
      )}
      <div className="windows95-text flex flex-row items-center gap-2">
        <span className="w-20 shrink-0">{t("anilist.controls.progress")}</span>
        <Input
          type="number"
          min={0}
          max={anime.episodes ?? 9999}
          value={editProgress}
          onChange={handleSetEditProgress}
          aria-label={t("anilist.controls.progress")}
          className="w-20 text-xs"
        />
        {anime.episodes && (
          <span className="windows95-text text-xs">
            / {anime.episodes} {t("anilist.details.eps.short")}
          </span>
        )}
      </div>
      <div className="windows95-text flex flex-row items-center gap-2">
        <span className="w-20 shrink-0">{t("anilist.controls.repeat")}</span>
        <Input
          type="number"
          min={0}
          max={999}
          value={editRepeat}
          onChange={handleSetEditRepeat}
          aria-label={t("anilist.controls.repeat")}
          className="w-20 text-xs"
        />
      </div>
      <div className="windows95-text flex flex-row items-center gap-2">
        <span className="w-20 shrink-0">{t("anilist.controls.score")}</span>
        {usesNumericInput(format) ? (
          <Input
            type="number"
            min={0}
            max={format === "POINT_100" ? 100 : 10}
            step={numericInputStep(format)}
            value={editScore}
            onChange={handleSetEditScore}
            aria-label={t("anilist.controls.score")}
            aria-invalid={scoreInvalid}
            aria-describedby={scoreInvalid ? scoreErrorId : undefined}
            className="w-20 text-xs"
          />
        ) : (
          <Select value={editScore} onChange={handleSelectChange} options={scoreOptions(format)} />
        )}
        <span className="windows95-text text-xs">{scoreFormatSuffix(format)}</span>
      </div>
      {scoreInvalid && (
        <span id={scoreErrorId} className="text-destructive text-xs font-bold" role="alert">
          {scoreErrorMessage}
        </span>
      )}
      <div className="windows95-text flex flex-row items-start gap-2">
        <span className="w-20 shrink-0 pt-1">{t("anilist.controls.notes")}</span>
        <textarea
          value={editNotes}
          onChange={handleSetEditNotes}
          aria-label={t("anilist.controls.notes")}
          rows={3}
          className="windows95-border bg-field text-text min-w-0 flex-1 px-1 py-0.5 text-xs outline-0"
        />
      </div>
    </>
  );
}

function renderPart2({
  t,
  editStarted,
  handleSetEditStarted,
  editCompleted,
  handleInputChange,
  editPrivate,
  handleCheckboxChange,
  editHidden,
  setEditHidden,
  setFlagsTouched,
  customLists,
  selectedCustomLists,
  setEditCustomLists,
  saveError,
  scoreInvalid,
  listEntry,
  anime,
  saving,
  onSaved,
  onClose,
  setSaveError,
  handleSave,
  statusMissing,
}: {
  t: ReturnType<typeof useI18n>["t"];
  editStarted: string;
  handleSetEditStarted: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editCompleted: string;
  handleInputChange: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editPrivate: boolean;
  handleCheckboxChange: (checked: boolean) => void;
  editHidden: boolean;
  setEditHidden: React.Dispatch<React.SetStateAction<boolean>>;
  setFlagsTouched: React.Dispatch<React.SetStateAction<boolean>>;
  customLists: string[] | undefined;
  selectedCustomLists: Set<string>;
  setEditCustomLists: React.Dispatch<React.SetStateAction<string[]>>;
  saveError: string;
  scoreInvalid: boolean;
  listEntry: import("@/types/anilist/list.entry").ListEntryDraft | undefined;
  anime: import("@/types/anilist/anilist").AniMedia;
  saving: boolean;
  onSaved: (() => void) | undefined;
  onClose: (() => void) | undefined;
  setSaveError: React.Dispatch<React.SetStateAction<string>>;
  handleSave: () => Promise<void>;
  statusMissing: boolean;
}) {
  return (
    <>
      <div className="windows95-text flex flex-row items-center gap-2">
        <span className="w-20 shrink-0">{t("anilist.controls.started")}</span>
        <Input
          type="text"
          value={editStarted}
          placeholder="YYYY-MM-DD"
          onChange={handleSetEditStarted}
          aria-label={t("anilist.controls.started")}
          className="w-28 text-xs"
        />
        <span className="w-20 shrink-0">{t("anilist.controls.completed")}</span>
        <Input
          type="text"
          value={editCompleted}
          placeholder="YYYY-MM-DD"
          onChange={handleInputChange}
          aria-label={t("anilist.controls.completed")}
          className="w-28 text-xs"
        />
      </div>
      <div className="windows95-text flex flex-row items-center gap-4">
        <label className="flex cursor-pointer items-center gap-1 text-xs select-none">
          <Checkbox
            checked={editPrivate}
            onChange={handleCheckboxChange}
            aria-label={t("anilist.controls.private")}
          />
          <span>{t("anilist.controls.private")}</span>
        </label>
        <label className="flex cursor-pointer items-center gap-1 text-xs select-none">
          <Checkbox
            checked={editHidden}
            onChange={(checked) => {
              setEditHidden(checked);
              setFlagsTouched(true);
            }}
            aria-label={t("anilist.controls.hidden")}
          />
          <span>{t("anilist.controls.hidden")}</span>
        </label>
      </div>
      {(customLists ?? []).length > 0 && (
        <div className="windows95-text flex flex-row items-start gap-2">
          <span className="w-20 shrink-0 pt-1">{t("anilist.controls.custom.lists")}</span>
          <div className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
            {(customLists ?? []).map((name) => (
              <label
                key={name}
                className="flex cursor-pointer items-center gap-1 text-xs select-none"
              >
                <Checkbox
                  checked={selectedCustomLists.has(name)}
                  onChange={(checked) =>
                    setEditCustomLists((prev) =>
                      checked ? [...prev, name] : prev.filter((item) => item !== name),
                    )
                  }
                  aria-label={name}
                />
                <span className="truncate" title={name}>
                  {name}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      {saveError && !scoreInvalid && (
        <span className="text-destructive text-xs font-bold" role="alert">
          {saveError}
        </span>
      )}
      <div className="mt-0.5 flex flex-row justify-end gap-2">
        {listEntry !== undefined && (
          <DeleteListEntryButton
            animeId={anime.id}
            disabled={saving}
            onSaved={onSaved}
            onClose={onClose}
            onError={setSaveError}
          />
        )}
        <Button onClick={handleSave} loading={saving} disabled={statusMissing}>
          {t("anilist.controls.save")}
        </Button>
      </div>
    </>
  );
}

function renderPart3({
  listEntry,
  t,
}: {
  listEntry: import("@/types/anilist/list.entry").ListEntryDraft | undefined;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <div className="bg-secondary windows95-font text-title-text flex flex-row px-1 py-0.5 text-xs font-bold">
      {listEntry ? t("anilist.controls.edit.list") : t("anilist.controls.add.to.list")}
    </div>
  );
}

function renderPart4({
  t,
  editStatus,
  handleChange,
  listEntry,
  statusMissing,
  anime,
  editProgress,
  handleSetEditProgress,
  editRepeat,
  handleSetEditRepeat,
  format,
  editScore,
  handleSetEditScore,
  scoreInvalid,
  scoreErrorId,
  handleSelectChange,
  scoreErrorMessage,
  editNotes,
  handleSetEditNotes,
  editStarted,
  handleSetEditStarted,
  editCompleted,
  handleInputChange,
  editPrivate,
  handleCheckboxChange,
  editHidden,
  setEditHidden,
  setFlagsTouched,
  customLists,
  selectedCustomLists,
  setEditCustomLists,
  saveError,
  saving,
  onSaved,
  onClose,
  setSaveError,
  handleSave,
}: {
  t: ReturnType<typeof useI18n>["t"];
  editStatus: string;
  handleChange: (v: string) => void;
  listEntry: import("@/types/anilist/list.entry").ListEntryDraft | undefined;
  statusMissing: boolean;
  anime: import("@/types/anilist/anilist").AniMedia;
  editProgress: string;
  handleSetEditProgress: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editRepeat: string;
  handleSetEditRepeat: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  format: import("@/types/anilist/anilist.score").AnilistScoreFormat;
  editScore: string;
  handleSetEditScore: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  scoreInvalid: boolean;
  scoreErrorId: string;
  handleSelectChange: (v: string) => void;
  scoreErrorMessage: string;
  editNotes: string;
  handleSetEditNotes: (e: React.ChangeEvent<HTMLTextAreaElement, HTMLTextAreaElement>) => void;
  editStarted: string;
  handleSetEditStarted: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editCompleted: string;
  handleInputChange: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editPrivate: boolean;
  handleCheckboxChange: (checked: boolean) => void;
  editHidden: boolean;
  setEditHidden: React.Dispatch<React.SetStateAction<boolean>>;
  setFlagsTouched: React.Dispatch<React.SetStateAction<boolean>>;
  customLists: string[] | undefined;
  selectedCustomLists: Set<string>;
  setEditCustomLists: React.Dispatch<React.SetStateAction<string[]>>;
  saveError: string;
  saving: boolean;
  onSaved: (() => void) | undefined;
  onClose: (() => void) | undefined;
  setSaveError: React.Dispatch<React.SetStateAction<string>>;
  handleSave: () => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-2 p-1.5">
      <renderParts.part1
        t={t}
        editStatus={editStatus}
        handleChange={handleChange}
        listEntry={listEntry}
        statusMissing={statusMissing}
        anime={anime}
        editProgress={editProgress}
        handleSetEditProgress={handleSetEditProgress}
        editRepeat={editRepeat}
        handleSetEditRepeat={handleSetEditRepeat}
        format={format}
        editScore={editScore}
        handleSetEditScore={handleSetEditScore}
        scoreInvalid={scoreInvalid}
        scoreErrorId={scoreErrorId}
        handleSelectChange={handleSelectChange}
        scoreErrorMessage={scoreErrorMessage}
        editNotes={editNotes}
        handleSetEditNotes={handleSetEditNotes}
      />
      <renderParts.part2
        t={t}
        editStarted={editStarted}
        handleSetEditStarted={handleSetEditStarted}
        editCompleted={editCompleted}
        handleInputChange={handleInputChange}
        editPrivate={editPrivate}
        handleCheckboxChange={handleCheckboxChange}
        editHidden={editHidden}
        setEditHidden={setEditHidden}
        setFlagsTouched={setFlagsTouched}
        customLists={customLists}
        selectedCustomLists={selectedCustomLists}
        setEditCustomLists={setEditCustomLists}
        saveError={saveError}
        scoreInvalid={scoreInvalid}
        listEntry={listEntry}
        anime={anime}
        saving={saving}
        onSaved={onSaved}
        onClose={onClose}
        setSaveError={setSaveError}
        handleSave={handleSave}
        statusMissing={statusMissing}
      />
    </div>
  );
}

function useLogicPart1({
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
}: {
  statusMissing: boolean;
  scoreInvalid: boolean;
  setSaveError: React.Dispatch<React.SetStateAction<string>>;
  scoreErrorMessage: string;
  editStarted: string;
  editCompleted: string;
  t: ReturnType<typeof useI18n>["t"];
  editStatus: string;
  editProgress: string;
  maxEpisodes: number;
  scoreCheck: import("@/types/anilist/anilist.score").ValidatedScore;
  editNotes: string;
  editRepeat: string;
  editPrivate: boolean;
  editHidden: boolean;
  flagsTouched: boolean;
  editCustomLists: string[];
  listEntry: import("@/types/anilist/list.entry").ListEntryDraft | undefined;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  queryClient: import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB")._;
  anime: import("@/types/anilist/anilist").AniMedia;
  customLists: string[] | undefined;
  onSaved: (() => void) | undefined;
  onClose: (() => void) | undefined;
  setListsRequested: React.Dispatch<React.SetStateAction<boolean>>;
  setEditStatus: React.Dispatch<React.SetStateAction<string>>;
  setEditProgress: React.Dispatch<React.SetStateAction<string>>;
  setEditRepeat: React.Dispatch<React.SetStateAction<string>>;
  setEditScore: React.Dispatch<React.SetStateAction<string>>;
}) {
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
    await (async () => {
      const previousStatus = readListStatus(queryClient, anime.id);
      const previous = queryClient.getQueryData<AnilistRouteData>(queryKeys.anilistData());

      if (previousStatus !== null) {
        patchListEntry(queryClient, anime.id, values);
      } else {
        insertListEntry(queryClient, anime, values);
      }

      const startedAt = performance.now();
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
        console.warn("anilist.save.failed", {
          elapsedMs: Math.round(performance.now() - startedAt),
          mediaId: anime.id,
          progress: values.progress,
          status: values.list_status,
          error: reason,
        });
        setSaveError(t("anilist.controls.save.error.detail", { error: reason }));

        return;
      }

      queryClient.invalidateQueries({ queryKey: queryKeys.cardsShellScope() });
      queryClient.invalidateQueries({ queryKey: queryKeys.cardsPacksScope() });
      const reconciled = reconcileSavedEntry(queryClient, anime.id, previousStatus, values, saved);
      markOwnStatus(anime.id, reconciled.status);

      if (reconciled.bucketChanged) onSaved?.();
      onClose?.();
    })().finally(() => {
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

  return {
    handleSave,
    handleChange,
    handleSetEditProgress,
    handleSetEditRepeat,
    handleSetEditScore,
  };
}
