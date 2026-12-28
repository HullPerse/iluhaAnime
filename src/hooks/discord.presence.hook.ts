import { useEffect, useMemo } from "react";

import { discordApi } from "@/api/discord.api";
import { useI18n } from "@/hooks/i18n.hook";
import { useDebouncedValue } from "@/hooks/pacer.hook";
import { useCell } from "@hullperse/hp_utils/react";
import {
  buildDetailActivity,
  buildIdleActivity,
  buildReadingActivity,
  buildSearchActivity,
  samePresence,
} from "@/lib/core/system/presence.utils";
import { reportPresenceCommand } from "@/lib/core/system/presence.command.utils";
import { useUserAnilistData } from "@/hooks/anilist/user.data.hook";
import { presenceAtoms } from "@/store/presence.store";
import { settingsAtoms } from "@/store/settings.store";
import type { DiscordActivity } from "@/types/core/discord";
import type { TabId } from "@/types/ui/settings";

const PRESENCE_DEBOUNCE_MS = 800;

function sendPresence(activity: DiscordActivity | null): void {
  const request = activity ? discordApi.set("main", activity) : discordApi.clear("main");
  reportPresenceCommand(request, "discord.presence.main");
}

export function useDiscordPresence(activeTab: TabId): void {
  const enabled = useCell(settingsAtoms.discordRpcEnabled);
  const searching = useCell(presenceAtoms.search);
  const detail = useCell(presenceAtoms.detail);
  const reading = useCell(presenceAtoms.reading);
  const { t } = useI18n();
  const { user } = useUserAnilistData();

  const activity = useMemo<DiscordActivity | null>(() => {
    if (!enabled) return null;

    if (reading) return buildReadingActivity(reading, t);

    if (detail) return buildDetailActivity(detail, t);

    if (activeTab === "search" && searching) return buildSearchActivity(t);

    return buildIdleActivity(user, t);
  }, [activeTab, detail, enabled, reading, searching, t, user]);

  const [scheduled] = useDebouncedValue(activity, {
    wait: PRESENCE_DEBOUNCE_MS,
    equal: samePresence,
    enabled,
  });

  useEffect(() => {
    reportPresenceCommand(discordApi.configure(enabled), "discord.presence.configure");
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    sendPresence(scheduled);
  }, [enabled, scheduled]);

  useEffect(
    () => () => {
      reportPresenceCommand(discordApi.clear("main"), "discord.presence.clear");
    },
    [],
  );
}
