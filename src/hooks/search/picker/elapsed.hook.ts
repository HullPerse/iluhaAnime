import { useEffect, useRef, useState } from "react";
import { createInterval } from "@hullperse/hp_utils/interval";

import { PICKER_ELAPSED_TICK_MS } from "@/config/system/common.config";

export function usePickerElapsed(loading: boolean) {
  const [elapsed, setElapsed] = useState<number>(0);
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    if (loading) {
      const startedAt = Date.now();
      startRef.current = startedAt;
      setElapsed(0);
      const { cancel } = createInterval(() => {
        setElapsed(Math.floor((Date.now() - startedAt) / 1000));
      }, PICKER_ELAPSED_TICK_MS);

      return cancel;
    } else {
      startRef.current = null;
      setElapsed(0);
    }
  }, [loading]);

  return elapsed;
}
