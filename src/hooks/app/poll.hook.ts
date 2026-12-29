import { useEffect, useRef } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { useLiveResource } from "@/hooks/live.resource.hook";
import {
  notifyAniListSummary,
  pollAniListReleases,
  pollSiteNotifications,
} from "@/lib/anilist/anilist.notifications.utils";

export function useReleasePoll({
  isOnline,
  anilistPollIntvMin,
  anilistReleaseNotices,
  anilistTabEnabled,
  t,
}: {
  isOnline: boolean;
  anilistPollIntvMin: number;
  anilistReleaseNotices: boolean;
  anilistTabEnabled: boolean;
  t: ReturnType<typeof useI18n>["t"];
}) {
  const releaseCancelledRef = useRef<boolean>(false);

  useEffect(
    () => () => {
      releaseCancelledRef.current = true;
    },
    [releaseCancelledRef],
  );

  useLiveResource({
    intervalMs: Math.max(1, anilistPollIntvMin) * 60 * 1000,
    enabled: anilistReleaseNotices && anilistTabEnabled && isOnline,
    collectKeys: () => ["anilist-releases"],
    shouldFetch: () => true,
    fetch: async () => {
      const [releases, site] = await Promise.all([
        pollAniListReleases(t, () => releaseCancelledRef.current, {
          system: false,
          silent: true,
        }),
        pollSiteNotifications(t, () => releaseCancelledRef.current, {
          system: false,
          silent: true,
        }),
      ]);
      notifyAniListSummary(releases.added + site.added, t, true);

      return releases.ok;
    },
  });
}
