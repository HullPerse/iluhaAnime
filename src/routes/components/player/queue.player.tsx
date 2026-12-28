import {
  Check,
  ChevronDown,
  ChevronRight,
  FileVideo,
  ListVideo,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { useCell } from "@hullperse/hp_utils/react";
import {
  clearUpscaleAll as clearAll,
  clearUpscaleDone as clearDone,
  clearUpscaleErrors as clearErrors,
  removeUpscaleItem as removeItem,
  restartUpscaleItem as restartItem,
  setUpscalePaused as setPaused,
  upscaleItems,
  upscalePaused,
} from "@/store/upscale.store";

import { QueueItemDepth } from "@/routes/components/player/depth.player";

function QueuePanel({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const items = useCell(upscaleItems);
  const paused = useCell(upscalePaused);
  const { t } = useI18n();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const toggleTitle = useKeybindTitle(t("keybind.player.toggle.queue"), "player.toggle.queue");

  if (items.length === 0) {
    return null;
  }

  const STATUS_ICONS: Record<string, ReactNode> = {
    queued: <ListVideo className="text-hint size-3" />,
    processing: <SmallLoader size={3} className="text-highlight" />,
    done: <Check className="text-success size-3" />,
    error: <X className="text-destructive size-3" />,
  };
  const statusIcon = (status: string) => STATUS_ICONS[status];

  const activeCount = items.filter((i) => i.status !== "done").length;
  const hasProcessing = items.some((i) => i.status === "processing");
  const failedCount = items.filter((i) => i.status === "error").length;

  return (
    <section className="windows95-active-border bg-primary p-1">
      <renderParts.part1
        open={open}
        onToggle={onToggle}
        toggleTitle={toggleTitle}
        t={t}
        activeCount={activeCount}
        hasProcessing={hasProcessing}
        paused={paused}
        failedCount={failedCount}
        items={items}
      />
      <renderParts.part2
        open={open}
        paused={paused}
        t={t}
        items={items}
        expandedId={expandedId}
        setExpandedId={setExpandedId}
        statusIcon={statusIcon}
      />
    </section>
  );
}

export default QueuePanel;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  open,
  onToggle,
  toggleTitle,
  t,
  activeCount,
  hasProcessing,
  paused,
  failedCount,
  items,
}: {
  open: boolean;
  onToggle: () => void;
  toggleTitle: string;
  t: ReturnType<typeof useI18n>["t"];
  activeCount: number;
  hasProcessing: boolean;
  paused: boolean;
  failedCount: number;
  items: import("@/types/core/upscale").UpscaleQueueItem[];
}) {
  return (
    <div className="windows95-text mb-1 flex items-center gap-1 text-xs font-bold">
      <Button
        variant="bare"
        size="none"
        data-testid="queue-toggle"
        aria-expanded={open}
        onClick={onToggle}
        hint={toggleTitle}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left"
      >
        {open ? (
          <ChevronDown className="size-3 shrink-0" />
        ) : (
          <ChevronRight className="size-3 shrink-0" />
        )}{" "}
        <ListVideo className="size-3" />
        <span className="truncate">{t("player.queue.title", { count: activeCount })}</span>
      </Button>
      <div className="ml-auto flex gap-1">
        {(activeCount > 0 || hasProcessing) && (
          <Button
            size="icon"
            className="h-4 w-4"
            onClick={() => setPaused(!paused)}
            hint={paused ? t("player.queue.resume") : t("player.queue.pause")}
          >
            {paused ? <Play className="size-2.5" /> : <Pause className="size-2.5" />}
          </Button>
        )}
        {failedCount > 0 && (
          <Button
            size="icon"
            className="h-4 w-4"
            onClick={() => {
              items
                .filter((item) => item.status === "error")
                .forEach((item) => restartItem(item.id));
            }}
            hint={t("player.queue.retry.failed")}
          >
            <RefreshCw className="size-2.5" />
          </Button>
        )}
        <Button
          size="icon"
          className="h-4 w-4"
          onClick={clearDone}
          hint={t("player.queue.clear.done")}
        >
          <Trash2 className="size-2.5" />
        </Button>
        {failedCount > 0 && (
          <Button
            size="icon"
            className="h-4 w-4"
            onClick={clearErrors}
            hint={t("player.queue.clear.errors")}
          >
            <X className="size-2.5" />
          </Button>
        )}
        <Button
          size="icon"
          className="h-4 w-4"
          onClick={clearAll}
          hint={t("player.queue.clear.all")}
        >
          <X className="size-2.5" />
        </Button>
      </div>
    </div>
  );
}

function renderPart2({
  open,
  paused,
  t,
  items,
  expandedId,
  setExpandedId,
  statusIcon,
}: {
  open: boolean;
  paused: boolean;
  t: ReturnType<typeof useI18n>["t"];
  items: import("@/types/core/upscale").UpscaleQueueItem[];
  expandedId: string | null;
  setExpandedId: React.Dispatch<React.SetStateAction<string | null>>;
  statusIcon: (status: string) => React.ReactNode;
}) {
  return (
    open && (
      <>
        {paused && (
          <div className="windows95-text text-highlight mb-1 text-xs">
            {t("player.queue.paused")}
          </div>
        )}
        <div data-no-wheel className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
          {items.map((item) => (
            <div
              key={item.id}
              className="windows95-text bg-field flex flex-col px-1 py-0.5 text-xs"
            >
              <div className="flex items-center gap-1">
                <Button
                  variant="bare"
                  size="none"
                  aria-expanded={expandedId === item.id}
                  onClick={() => setExpandedId((id) => (id === item.id ? null : item.id))}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left"
                >
                  {item.jobType === "convert" ? (
                    <FileVideo className="text-hint size-3" />
                  ) : (
                    statusIcon(item.status)
                  )}
                  {item.jobType === "convert" && item.status === "processing" && (
                    <SmallLoader size={3} className="text-highlight" />
                  )}
                  <span className="flex-1 truncate">{item.name}</span>
                </Button>
                {item.status === "queued" && (
                  <Button
                    size="icon"
                    className="h-3 w-3"
                    onClick={() => removeItem(item.id)}
                    hint={t("common.delete")}
                  >
                    <X className="size-2" />
                  </Button>
                )}
                {item.status === "error" && (
                  <>
                    <span className="text-destructive max-w-25 truncate" title={item.error}>
                      {item.error}
                    </span>
                    <Button
                      size="icon"
                      className="h-3 w-3"
                      onClick={() => restartItem(item.id)}
                      hint={t("player.queue.retry")}
                    >
                      <RefreshCw className="size-2" />
                    </Button>
                  </>
                )}
                {item.status === "processing" && item.current !== undefined && (
                  <div className="flex min-w-0 items-center gap-1">
                    <ProgressBar value={item.progress} max={100} className="h-4 w-20" />
                    <span className="w-8 shrink-0 text-right text-xs">{item.progress}%</span>
                    {item.speed !== undefined && item.speed > 0 && (
                      <span
                        className="text-hint shrink-0 text-xs tabular-nums"
                        title={
                          item.total !== undefined ? `${item.current}/${item.total}` : undefined
                        }
                      >
                        {item.speed.toFixed(1)}x
                      </span>
                    )}
                  </div>
                )}
                {(item.status === "queued" || item.status === "done") && (
                  <Button
                    size="icon"
                    className="h-3 w-3"
                    onClick={() => removeItem(item.id)}
                    hint={t("common.delete")}
                  >
                    <X className="size-2" />
                  </Button>
                )}
                {item.status === "processing" && (
                  <Button
                    size="icon"
                    className="h-3 w-3"
                    onClick={() => removeItem(item.id)}
                    hint={t("player.queue.cancel")}
                  >
                    <X className="size-2" />
                  </Button>
                )}
              </div>
              {expandedId === item.id && <QueueItemDepth item={item} />}
            </div>
          ))}
        </div>
      </>
    )
  );
}
