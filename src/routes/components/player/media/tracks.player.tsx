import { useCallback } from "react";
import { useI18n } from "@/hooks/i18n.hook";
import { sortTracksByLanguage, trackOptions } from "@/lib/torrent/tracks.utils";
import type { MpvTrack } from "@/types/player/video.player";

import TrackDropdown from "@/routes/components/player/media/dropdown.tracks";

function Tracks({
  tracks,
  onSelectAudio,
  onSelectSub,
  onAddAudio,
  onAddSubtitle,
}: {
  tracks: MpvTrack[];
  onSelectAudio: (id: number | "no") => void;
  onSelectSub: (id: number | "no") => void;
  onAddAudio: () => void;
  onAddSubtitle: () => void;
}) {
  const { t } = useI18n();
  const audio = sortTracksByLanguage(tracks.filter((track) => track.type === "audio"));
  const subs = sortTracksByLanguage(tracks.filter((track) => track.type === "sub"));
  const selectedAudio = audio.find((track) => track.selected)?.id ?? null;
  const selectedSub = subs.find((track) => track.selected)?.id ?? null;

  const handleSelectAudio = useCallback<(id: string) => void>(
    (id) => onSelectAudio(id === "no" ? "no" : Number(id)),
    [onSelectAudio],
  );
  const handleSelectSub = useCallback<(id: string) => void>(
    (id) => onSelectSub(id === "no" ? "no" : Number(id)),
    [onSelectSub],
  );

  return (
    <section className="flex h-6 items-center gap-1 px-1">
      <TrackDropdown
        label={t("player.media.tracks.audio")}
        options={trackOptions(audio)}
        value={selectedAudio === null ? null : String(selectedAudio)}
        onSelect={handleSelectAudio}
        onAdd={onAddAudio}
        addLabel={t("player.media.tracks.add.audio")}
      />
      <TrackDropdown
        label={t("player.media.tracks.subs.short")}
        options={trackOptions(subs)}
        value={selectedSub === null ? null : String(selectedSub)}
        noneLabel={t("player.media.tracks.none")}
        allowNone
        onSelect={handleSelectSub}
        onAdd={onAddSubtitle}
        addLabel={t("player.media.tracks.add.subtitle")}
      />
    </section>
  );
}

export default Tracks;
