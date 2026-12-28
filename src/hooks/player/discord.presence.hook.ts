import { useEffect, useMemo, useRef } from "react";

import { discordApi } from "@/api/discord.api";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import {
  buildPlayerActivity,
  presenceDrifted,
  samePresenceCard,
} from "@/lib/core/system/presence.utils";
import { reportPresenceCommand } from "@/lib/core/system/presence.command.utils";
import { playbackAtoms, streamSession } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";
import type { DiscordActivity } from "@/types/core/discord";

export function usePlayerDiscord(): void {
  const enabled = useCell(settingsAtoms.discordRpcEnabled);
  const parseTitles = useCell(settingsAtoms.parseTitlesPlayer);
  const path = useCell(playbackAtoms.path);
  const hasFile = useCell(playbackAtoms.hasFile);
  const paused = useCell(playbackAtoms.paused);
  const eofReached = useCell(playbackAtoms.eofReached);
  const liveDuration = useCell(playbackAtoms.duration);
  const durationHint = useCell(playbackAtoms.durationHint);
  const duration = liveDuration > 0 ? liveDuration : durationHint;
  const timePos = useCell(playbackAtoms.timePos);
  const stream = useCell(streamSession);
  const { t } = useI18n();

  const activity = useMemo<DiscordActivity | null>(() => {
    if (!enabled) return null;

    return buildPlayerActivity(
      {
        stream,
        path,
        hasFile,
        paused,
        eofReached,
        duration,
        timePos,
        parseTitles,
      },
      t,
    );
  }, [enabled, parseTitles, path, hasFile, paused, eofReached, duration, timePos, stream, t]);

  const lastSentRef = useRef<DiscordActivity | null>(null);

  useEffect(() => {
    if (!enabled) {
      lastSentRef.current = null;

      return;
    }

    if (activity === null) {
      lastSentRef.current = null;
      reportPresenceCommand(discordApi.clear("player"), "discord.presence.player.clear");

      return;
    }

    const previous = lastSentRef.current;

    const condition =
      previous === null ||
      !samePresenceCard(previous, activity) ||
      presenceDrifted(previous, activity);

    if (condition) {
      lastSentRef.current = activity;
      reportPresenceCommand(discordApi.set("player", activity), "discord.presence.player");
    }
  }, [enabled, activity]);

  useEffect(
    () => () => {
      reportPresenceCommand(discordApi.clear("player"), "discord.presence.player.unmount");
    },
    [],
  );
}
