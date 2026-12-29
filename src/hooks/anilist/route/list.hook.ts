import { useCell } from "@hullperse/hp_utils/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { AniListCollection, GlobalSort } from "@/types/anilist/anilist";

export function useAnilistListState({
  lists,
  setCurrentList,
}: {
  lists: AniListCollection[];
  setCurrentList: Dispatch<SetStateAction<string>>;
}) {
  const handleListCollapse = useCallback<(name: string) => void>((name: string) => {
    const current = settingsAtoms.anilistCollapsedLists.get();
    const next = current.includes(name)
      ? current.filter((item) => item !== name)
      : [...current, name];
    patchSettings({ anilistCollapsedLists: next });
  }, []);
  const [globalSort, setGlobalSort] = useState<GlobalSort>({
    key: "relevance",
    dir: "desc",
  });
  const [page, setPage] = useState<number>(1);
  const pageSize = useCell(settingsAtoms.anilistPageSize);
  const suggestionBoost = useCell(settingsAtoms.anilistSuggestionBoost);
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (lists.length === 0) return;
    setCurrentList((prev) => {
      if (prev) return prev;
      const first = lists.find((c) => c.entries.length > 0);

      return first?.name ?? "";
    });
  }, [lists, setCurrentList]);

  return {
    handleListCollapse,
    globalSort,
    setGlobalSort,
    page,
    setPage,
    pageSize,
    suggestionBoost,
    scrollRef,
  };
}
