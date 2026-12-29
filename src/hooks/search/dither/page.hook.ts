import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { reportBackgroundError, attempt } from "@hullperse/hp_utils/attempt";

import { systemApi } from "@/api/system.api";
import { DITHER_PLACEHOLDER_ID } from "@/config/graphics/dither.config";
import type { useI18n } from "@/hooks/i18n.hook";
import { toUserImage } from "@/lib/graphics/image.utils";
import { showError } from "@/lib/core/ui/notification.utils";
import type { UserImage } from "@/types/core/userimage";

export function useDitherPageImages({
  pagedIds,
  rows,
  setRows,
  setPageLoading,
  t,
}: {
  pagedIds: string[];
  rows: Record<string, UserImage>;
  setRows: Dispatch<SetStateAction<Record<string, UserImage>>>;
  setPageLoading: Dispatch<SetStateAction<boolean>>;
  t: ReturnType<typeof useI18n>["t"];
}) {
  useEffect(() => {
    const missing = pagedIds.filter((id) => id !== DITHER_PLACEHOLDER_ID && rows[id] === undefined);

    if (missing.length === 0) return;
    let cancelled = false;
    setPageLoading(true);
    attempt(systemApi.getDitherImages(missing))
      .then(([data, error]) => {
        if (cancelled) return;

        if (error) showError(t("common.error"), t("search.dither.load.error"));
        else {
          setRows((prev) => {
            const next = { ...prev };

            for (const image of data.map(toUserImage)) next[image.id] = image;

            return next;
          });
        }
        setPageLoading(false);

        return null;
      })
      .catch((error: unknown) =>
        reportBackgroundError("srcroutescomponentssearchmoderndithersettings.dither", error),
      );

    return () => {
      cancelled = true;
    };
  }, [pagedIds, rows, t, setPageLoading, setRows]);
}
