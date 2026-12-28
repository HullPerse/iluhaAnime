import { useEffect, useRef } from "react";

import { showInfo } from "@/lib/core/ui/notification.utils";
import type { TranslationKey, TranslationVariables } from "@/types/core/i18n";

export function useDailyRewardNotice(
  result: { rewardPackId: string | null } | null,
  t: (key: TranslationKey, variables?: TranslationVariables) => string,
): void {
  const notified = useRef<boolean>(result !== null);

  useEffect(() => {
    if (result === null || result.rewardPackId === null || notified.current) return;
    notified.current = true;
    showInfo(t("collection.game.rewardNotice.title"), t("collection.game.reward"));
  }, [result, t]);
}
