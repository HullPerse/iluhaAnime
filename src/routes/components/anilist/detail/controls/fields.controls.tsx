import type { ChangeEvent } from "react";

import { Input } from "@/components/ui/input.component";
import Select from "@/components/ui/select.component";
import { listStatusOptions } from "@/config/system/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import {
  numericInputStep,
  scoreFormatSuffix,
  scoreOptions,
  usesNumericInput,
} from "@/lib/anilist/anilist.score.utils";
import type { AniMedia } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { ListEntryDraft } from "@/types/anilist/list.entry";

function ControlFields({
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
  listEntry: ListEntryDraft | undefined;
  statusMissing: boolean;
  anime: AniMedia;
  editProgress: string;
  handleSetEditProgress: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editRepeat: string;
  handleSetEditRepeat: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  format: AnilistScoreFormat;
  editScore: string;
  handleSetEditScore: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  scoreInvalid: boolean;
  scoreErrorId: string;
  handleSelectChange: (v: string) => void;
  scoreErrorMessage: string;
  editNotes: string;
  handleSetEditNotes: (e: ChangeEvent<HTMLTextAreaElement, HTMLTextAreaElement>) => void;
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

export default ControlFields;
