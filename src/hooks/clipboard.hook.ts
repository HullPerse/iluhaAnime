import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { attempt } from "@hullperse/hp_utils/attempt";
import { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_COPY_MS = 1500;

export function useClipboard(duration = DEFAULT_COPY_MS) {
  const [copied, setCopied] = useState<boolean>(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const copy = useCallback(
    async (value: string) => {
      const [, pluginError] = await attempt(writeText(value));
      let error = pluginError;

      if (error !== null && typeof navigator !== "undefined" && navigator.clipboard) {
        const [, nativeError] = await attempt(navigator.clipboard.writeText(value));
        error = nativeError;
      }

      if (timer.current !== null) clearTimeout(timer.current);

      if (error !== null) {
        setCopied(false);

        return error;
      }

      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), duration);

      return null;
    },
    [duration],
  );

  return { copied, copy };
}
