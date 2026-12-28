import { useCallback } from "react";

import { useAppQuery } from "@/hooks/app.query.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { checkForUpdates } from "@/lib/core/system/update.utils";
import { openUpdatePrompt } from "@/store/update.store";
import type { UpdateCheckOutcome } from "@/types/core/update";

export function useUpdateCheck() {
  const isOnline = useOnlineStatus();
  const { data, isFetching, refetch } = useAppQuery("static", {
    queryKey: queryKeys.appUpdates(),
    queryFn: checkForUpdates,
    enabled: isOnline,
    retry: false,
  });

  const check = useCallback<
    () => Promise<UpdateCheckOutcome>
  >(async (): Promise<UpdateCheckOutcome> => {
    if (!isOnline) return { status: "offline" };

    if (data) {
      openUpdatePrompt();

      return { status: "available", update: data };
    }

    const result = await refetch();

    if (result.error !== null) return { status: "error", error: result.error };

    if (result.data) {
      openUpdatePrompt();

      return { status: "available", update: result.data };
    }

    return { status: "none" };
  }, [data, isOnline, refetch]);

  return { data, isFetching, check };
}
