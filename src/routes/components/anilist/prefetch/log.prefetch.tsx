import type { RefObject } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

function PrefetchLog({
  t,
  log,
  logRef,
  running,
  cancel,
}: {
  t: ReturnType<typeof useI18n>["t"];
  log: string[];
  logRef: RefObject<HTMLDivElement | null>;
  running: boolean;
  cancel: () => Promise<void>;
}) {
  if (log.length === 0 && !running) return null;

  return (
    <div className="flex flex-col gap-1">
      {running && (
        <Button onClick={cancel} variant="error" className="h-auto px-2 py-0.5 text-xs">
          {t("anilist.prefetch.stop")}
        </Button>
      )}
      <div
        ref={logRef}
        className="windows95-border windows95-text bg-field h-40 overflow-y-auto p-1 text-xs leading-tight wrap-break-word whitespace-pre-wrap"
      >
        {log.map((line, index) => (
          <div key={`${line}-${index}`}>{line}</div>
        ))}
      </div>
    </div>
  );
}

export default PrefetchLog;
