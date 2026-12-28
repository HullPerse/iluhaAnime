import { useState } from "react";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { readPlaylistEntries } from "@/lib/player/playback.utils";
import { radioQualityChoices } from "@/lib/player/radio.quality.utils";
import { playbackAtoms, playbackIsLive } from "@/store/player.store";
import TrackDropdown from "@/routes/components/player/media/dropdown.tracks";

function RadioQuality({ onPlayIndex }: { onPlayIndex: (index: number) => Promise<void> }) {
  const { t } = useI18n();
  const live = useDerived(playbackIsLive);
  const path = useCell(playbackAtoms.path);
  const count = useCell(playbackAtoms.playlistCount);
  const [switching, setSwitching] = useState<boolean>(false);
  const query = useAppQuery("static", {
    queryKey: queryKeys.playerRadioPlaylist(path, count),
    queryFn: readPlaylistEntries,
    enabled: live && count > 1,
  });
  const choices = radioQualityChoices(query.data ?? []);

  if (!live || choices.length < 2) return null;
  const select = async (value: string) => {
    const choice = choices.find((entry) => entry.url === value);

    if (!choice || choice.url === path) return;
    setSwitching(true);
    const [, error] = await attempt(
      readPlaylistEntries().then((entries) => {
        const current = entries.find((entry) => entry.filename === choice.url);

        if (!current) throw new Error(t("player.radio.unavailable"));

        return onPlayIndex(current.index);
      }),
    );
    setSwitching(false);

    if (error) showError(t("player.folder.open.failed.player"), formatErrorDetail(error));
  };

  return (
    <section className="border-muted flex h-6 items-center border-r-2 px-1">
      <TrackDropdown
        label={t("player.stream.quality")}
        value={path}
        disabled={switching}
        options={choices.map((entry) => ({
          value: entry.url,
          main: t("player.radio.bitrate", { n: entry.bitrate }),
        }))}
        onSelect={(value) => ignore(select(value))}
      />
    </section>
  );
}

export default RadioQuality;
