import { useEffect } from "react";

import { useCell } from "@hullperse/hp_utils/react";
import { useUpdateCheck } from "@/hooks/update.hook";
import { openUpdatePrompt, updateAtoms } from "@/store/update.store";

export function useAppUpdate() {
  const { data: update } = useUpdateCheck();
  const updatePromptOpen = useCell(updateAtoms.promptOpen);

  useEffect(() => {
    if (update) openUpdatePrompt();
  }, [update]);

  return { update, updatePromptOpen };
}
