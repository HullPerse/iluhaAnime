import { useCallback, useEffect, useState } from "react";

import { useCell } from "@hullperse/hp_utils/react";
import { deeplinkAtoms } from "@/store/deeplink.store";
import type { AnilistActivityTab, AnilistModalName, AnilistModalViews } from "@/types/ui/modals";

const CLOSED_VIEWS: AnilistModalViews = {
  auth: false,
  recs: false,
  favourites: false,
  browse: false,
  stats: false,
  prefetch: false,
  spotlight: false,
  friends: false,
  filters: false,
  activity: { open: false, tab: "feed" },
};

export function useAnilistModals() {
  const [views, setViews] = useState<AnilistModalViews>(CLOSED_VIEWS);
  const target = useCell(deeplinkAtoms.target);
  useEffect(() => {
    if (!target) return;
    setViews(CLOSED_VIEWS);
  }, [target]);
  const handleOpenModal = useCallback<(name: AnilistModalName) => void>(
    (name: AnilistModalName) => {
      setViews((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
    },
    [],
  );
  const handleCloseModal = useCallback<(name: AnilistModalName) => void>(
    (name: AnilistModalName) => {
      setViews((prev) => (prev[name] ? { ...prev, [name]: false } : prev));
    },
    [],
  );
  const handleOpenActivity = useCallback<(tab: AnilistActivityTab) => void>(
    (tab: AnilistActivityTab) => {
      setViews((prev) => ({ ...prev, activity: { open: true, tab } }));
    },
    [],
  );
  const handleCloseActivity = useCallback<() => void>(() => {
    setViews((prev) =>
      prev.activity.open ? { ...prev, activity: { ...prev.activity, open: false } } : prev,
    );
  }, []);

  return { views, handleOpenModal, handleCloseModal, handleOpenActivity, handleCloseActivity };
}
