import { useDraggable, useDroppable } from "@dnd-kit/core";
import { cn } from "cn";
import { AlertTriangle, GripVertical } from "lucide-react";
import { useCallback, memo, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { NO_TORRENT_FILES } from "@/config/system/common.config";
import { useI18n } from "@/hooks/i18n.hook";
import { areTorrentItemsEqual, partialDeleteNote } from "@/lib/torrent/torrent.item.utils";
import { formatDragTransform } from "@/lib/ui/drag.utils";
import type { TorrentItemProps as Props } from "@/types/torrent/torrent";

import { TorrentPeersModal } from "@/routes/components/torrent/peers.torrent";
import { DeleteTorrentDialog } from "@/routes/components/torrent/sections/delete.sections";
import { TorrentProblem } from "@/routes/components/torrent/sections/error.sections";
import { TorrentFiles } from "@/routes/components/torrent/sections/files.sections";
import { TorrentHeader } from "@/routes/components/torrent/sections/header.sections";
import { TorrentProgress } from "@/routes/components/torrent/sections/progress.sections";
import { SparseWarning } from "@/routes/components/torrent/sparse.warning.torrent";

function TorrentItem({
  item,
  files,
  filesError,
  isExpanded,
  selected,
  busy,
  queue,
  onToggleExpand,
  onSelectChange,
  onPause,
  onResume,
  onSeedChange,
  onRemove,
  onUpdateFiles,
  onFilePriorityChange,
  onApplyQueue,
  onSetSequential,
  onRecreate,
  onRedownload,
  onRecheck,
  onRecheckPaused,
  onUpdateRequest,
}: Props) {
  const [pendingDelete, setPendingDelete] = useState<boolean>(false);
  const [showPeers, setShowPeers] = useState<boolean>(false);
  const isPaused = item.state === "paused";
  const isLive = item.state === "live";
  const { t } = useI18n();
  const partialNote = pendingDelete ? partialDeleteNote(files, t) : undefined;
  const changedNames = item.external_changed_files.join(", ");
  const externalBadge = isPaused
    ? {
        label: t("torrent.paused.external"),
        hint: t("torrent.paused.external.hint"),
        recheck: t("torrent.paused.recheck"),
        handleRecheck: onRecheckPaused,
      }
    : {
        label: t("torrent.external.changed"),
        hint: t("torrent.external.hint"),
        recheck: t("torrent.external.recheck"),
        handleRecheck: onRecheck,
      };
  const externalChangedTitle = [externalBadge.hint, changedNames].filter(Boolean).join("\n");
  const draggable = queue !== null;
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    setActivatorNodeRef,
    transform,
    isDragging,
  } = useDraggable({ id: item.id, disabled: !draggable });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: item.id, disabled: !draggable });

  const handleref = useCallback<(node: HTMLDivElement | null) => void>(
    (node) => {
      setDragRef(node);
      setDropRef(node);
    },
    [setDragRef, setDropRef],
  );
  const handleSetShowPeers = useCallback<() => void>(() => setShowPeers(true), [setShowPeers]);
  const handleDelete = useCallback<() => void>(() => setPendingDelete(true), [setPendingDelete]);
  const handleClose = useCallback<() => void>(() => setShowPeers(false), [setShowPeers]);
  const handleWithFiles = useCallback<() => void>(() => {
    onRemove(true);
    setPendingDelete(false);
  }, [onRemove, setPendingDelete]);
  const handleKeepFiles = useCallback<() => void>(() => {
    onRemove(false);
    setPendingDelete(false);
  }, [onRemove, setPendingDelete]);

  return (
    <div
      ref={handleref}
      data-testid="torrent-item"
      className={cn(
        "windows95-active-border bg-primary hover:bg-surface flex flex-col gap-2 p-2",
        isOver && !isDragging && "windows95-border",
      )}
      style={{
        transform: formatDragTransform(transform),
        position: isDragging ? "relative" : undefined,
        zIndex: isDragging ? "var(--z-sticky)" : undefined,
        opacity: isDragging ? 0.85 : undefined,
      }}
    >
      <renderParts.part1
        item={item}
        selected={selected}
        onSelectChange={onSelectChange}
        isLive={isLive}
        isPaused={isPaused}
        busy={busy}
        queue={queue}
        onPause={onPause}
        onResume={onResume}
        onSeedChange={onSeedChange}
        onSetSequential={onSetSequential}
        onRecheck={onRecheck}
        handleSetShowPeers={handleSetShowPeers}
        handleDelete={handleDelete}
        setActivatorNodeRef={setActivatorNodeRef}
        t={t}
        listeners={listeners}
        attributes={attributes}
        isExpanded={isExpanded}
        externalChangedTitle={externalChangedTitle}
        externalBadge={externalBadge}
        changedNames={changedNames}
        files={files}
        onToggleExpand={onToggleExpand}
        onUpdateFiles={onUpdateFiles}
        onFilePriorityChange={onFilePriorityChange}
        onApplyQueue={onApplyQueue}
        onRedownload={onRedownload}
        onUpdateRequest={onUpdateRequest}
      />
      <renderParts.part2
        filesError={filesError}
        files={files}
        t={t}
        item={item}
        onRecheck={onRecheck}
        onRecreate={onRecreate}
        showPeers={showPeers}
        handleClose={handleClose}
        pendingDelete={pendingDelete}
        partialNote={partialNote}
        handleWithFiles={handleWithFiles}
        handleKeepFiles={handleKeepFiles}
        setPendingDelete={setPendingDelete}
      />
    </div>
  );
}

export default memo(TorrentItem, areTorrentItemsEqual);

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  item,
  selected,
  onSelectChange,
  isLive,
  isPaused,
  busy,
  queue,
  onPause,
  onResume,
  onSeedChange,
  onSetSequential,
  onRecheck,
  handleSetShowPeers,
  handleDelete,
  setActivatorNodeRef,
  t,
  listeners,
  attributes,
  isExpanded,
  externalChangedTitle,
  externalBadge,
  changedNames,
  files,
  onToggleExpand,
  onUpdateFiles,
  onFilePriorityChange,
  onApplyQueue,
  onRedownload,
  onUpdateRequest,
}: {
  item: import("@/types/torrent/torrent").TorrentInfo;
  selected: boolean;
  onSelectChange: (selected: boolean) => void;
  isLive: boolean;
  isPaused: boolean;
  busy: boolean;
  queue: { index: number; total: number; onMove: (delta: -1 | 1) => void } | null;
  onPause: () => void;
  onResume: () => void;
  onSeedChange: (enabled: boolean) => void;
  onSetSequential: (enabled: boolean) => void;
  onRecheck: () => void;
  handleSetShowPeers: () => void;
  handleDelete: () => void;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
  t: ReturnType<typeof useI18n>["t"];
  listeners:
    | import("../../../../node_modules/@dnd-kit/core/dist/hooks/utilities/useSyntheticListeners").SyntheticListenerMap
    | undefined;
  attributes: import("../../../../node_modules/@dnd-kit/core/dist/hooks/useDraggable").DraggableAttributes;
  isExpanded: boolean;
  externalChangedTitle: string;
  externalBadge: { label: string; hint: string; recheck: string; handleRecheck: () => void };
  changedNames: string;
  files: import("@/types/torrent/torrent").TorrentFileInfo[] | undefined;
  onToggleExpand: () => void;
  onUpdateFiles: (indices: number[]) => void;
  onFilePriorityChange: (
    indices: number[],
    priority: import("@/types/torrent/torrent").FilePriority,
  ) => void;
  onApplyQueue: (payload: import("@/types/torrent/torrent").TorrentQueueApply) => Promise<boolean>;
  onRedownload: (fileIndex: number) => void;
  onUpdateRequest: (request: {
    added: import("@/types/torrent/torrent").TorrentDetailFile[];
    details: import("@/types/torrent/torrent").TorrentDetails;
  }) => void;
}) {
  return (
    <>
      <TorrentHeader
        item={item}
        selected={selected}
        onSelectChange={onSelectChange}
        isLive={isLive}
        isPaused={isPaused}
        busy={busy}
        queue={queue}
        onPause={onPause}
        onResume={onResume}
        onSeedChange={onSeedChange}
        onSetSequential={onSetSequential}
        onRecheck={onRecheck}
        onPeers={handleSetShowPeers}
        onDelete={handleDelete}
        dragHandle={
          queue && (
            <span
              ref={setActivatorNodeRef}
              data-testid="torrent-drag-handle"
              className="text-hint shrink-0 cursor-grab active:cursor-grabbing"
              title={t("torrent.queue.drag")}
              aria-label={t("torrent.queue.drag")}
              {...listeners}
              {...attributes}
            >
              <GripVertical className="size-4" />
            </span>
          )
        }
      />
      <TorrentProgress item={item} />
      <SparseWarning item={item} isExpanded={isExpanded} />
      {item.external_changes && (
        <div className="flex items-center gap-1">
          <span
            role="status"
            data-testid="torrent-external-badge"
            className="text-torrent-missing windows95-font flex min-w-0 items-center gap-1 text-xs"
            title={externalChangedTitle}
          >
            <AlertTriangle className="size-3 shrink-0" />
            <span className="truncate">
              {externalBadge.label}
              {changedNames && `: ${changedNames}`}
            </span>
          </span>
          <Button
            className="windows95-text text-xs"
            disabled={busy}
            onClick={externalBadge.handleRecheck}
          >
            {externalBadge.recheck}
          </Button>
        </div>
      )}
      <TorrentFiles
        item={item}
        files={files ?? NO_TORRENT_FILES}
        isExpanded={isExpanded}
        onToggleExpand={onToggleExpand}
        onResume={onResume}
        onUpdateFiles={onUpdateFiles}
        onFilePriorityChange={onFilePriorityChange}
        onApplyQueue={onApplyQueue}
        onRedownload={onRedownload}
        onUpdateRequest={onUpdateRequest}
      />
    </>
  );
}

function renderPart2({
  filesError,
  files,
  t,
  item,
  onRecheck,
  onRecreate,
  showPeers,
  handleClose,
  pendingDelete,
  partialNote,
  handleWithFiles,
  handleKeepFiles,
  setPendingDelete,
}: {
  filesError: string | undefined;
  files: import("@/types/torrent/torrent").TorrentFileInfo[] | undefined;
  t: ReturnType<typeof useI18n>["t"];
  item: import("@/types/torrent/torrent").TorrentInfo;
  onRecheck: () => void;
  onRecreate: () => void;
  showPeers: boolean;
  handleClose: () => void;
  pendingDelete: boolean;
  partialNote: string | undefined;
  handleWithFiles: () => void;
  handleKeepFiles: () => void;
  setPendingDelete: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <>
      {filesError && (files?.length ?? 0) === 0 && (
        <span className="text-destructive windows95-text px-0.5 py-0.5">
          {t("torrent.files.error")}: {filesError}
        </span>
      )}
      {(item.error || item.missing_files) && (
        <TorrentProblem
          error={item.error}
          missing={item.missing_files}
          onRecheck={onRecheck}
          onRecreate={onRecreate}
        />
      )}
      {showPeers && (
        <TorrentPeersModal id={item.id} infoHash={item.info_hash} open onClose={handleClose} />
      )}
      {pendingDelete && (
        <DeleteTorrentDialog
          open
          message={t("torrent.delete.message")}
          note={partialNote}
          keepLabel={partialNote ? t("torrent.keep.unfinished") : undefined}
          onWithFiles={handleWithFiles}
          onKeepFiles={handleKeepFiles}
          onClose={() => setPendingDelete(false)}
        />
      )}
    </>
  );
}
