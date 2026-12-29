import { useAnilistForm } from "@/hooks/anilist/controls.hook";
import ControlFields from "@/routes/components/anilist/detail/controls/fields.controls";
import ControlHeader from "@/routes/components/anilist/detail/controls/header.controls";
import ControlOptions from "@/routes/components/anilist/detail/controls/options.controls";
import type { AniMedia } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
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
  const {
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
    saving,
    saveError,
    setEditHidden,
    setFlagsTouched,
    setEditCustomLists,
    setSaveError,
    customLists,
    selectedCustomLists,
    scoreInvalid,
    scoreErrorMessage,
    scoreErrorId,
    statusMissing,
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
  } = useAnilistForm({ anime, listEntry, scoreFormat, isLoggedIn, onSaved, onClose });

  return (
    <div className="windows95-border">
      <ControlHeader listEntry={listEntry} t={t} />
      <div className="flex flex-col gap-2 p-1.5">
        <ControlFields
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
        <ControlOptions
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
    </div>
  );
}

export default AniListActionControls;
