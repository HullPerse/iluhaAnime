import type { TorrentRowProps } from "@/types/ui/row.torrent";
import { memo, useCallback, useMemo } from "react";

import { useTorrentItemActions } from "@/hooks/torrent/actions.hook";
import TorrentItem from "@/routes/components/torrent/item.torrent";

export const TorrentRow = memo(
  ({
    item,
    files,
    filesError,
    isExpanded,
    selected,
    busy,
    queueIndex,
    queueTotal,
    queueEnabled,
    onMoveQueue,
    onToggleExpand,
    onSelectChange,
  }: TorrentRowProps) => {
    const actions = useTorrentItemActions(item);
    const {
      onPause: handlePause,
      onResume: handleResume,
      onSeedChange: handleSeedChange,
      onRemove: handleRemove,
      onUpdateFiles: handleUpdateFiles,
      onFilePriorityChange: handleFilePriority,
      onApplyQueue: handleApplyQueue,
      onSetSequential: handleSetSequential,
      onRecreate: handleRecreate,
      onRedownload: handleRedownload,
      onRecheck: handleRecheck,
      onRecheckPaused: handleRecheckPaused,
      onUpdateRequest: handleUpdateRequest,
    } = actions;
    const queue = useMemo<{ index: number; total: number; onMove: (delta: -1 | 1) => void } | null>(
      () =>
        queueEnabled
          ? {
              index: queueIndex,
              total: queueTotal,
              onMove: (delta: -1 | 1) => onMoveQueue(item.id, delta),
            }
          : null,
      [queueEnabled, queueIndex, queueTotal, onMoveQueue, item.id],
    );
    const handleToggleExpand = useCallback<() => void>(
      () => onToggleExpand(item.id),
      [item.id, onToggleExpand],
    );
    const handleSelectChange = useCallback<(value: boolean) => void>(
      (value: boolean) => onSelectChange(item.id, value),
      [item.id, onSelectChange],
    );

    return (
      <TorrentItem
        item={item}
        files={files}
        filesError={filesError}
        isExpanded={isExpanded}
        selected={selected}
        busy={busy}
        queue={queue}
        onToggleExpand={handleToggleExpand}
        onSelectChange={handleSelectChange}
        onPause={handlePause}
        onResume={handleResume}
        onSeedChange={handleSeedChange}
        onRemove={handleRemove}
        onUpdateFiles={handleUpdateFiles}
        onFilePriorityChange={handleFilePriority}
        onApplyQueue={handleApplyQueue}
        onSetSequential={handleSetSequential}
        onRecreate={handleRecreate}
        onRedownload={handleRedownload}
        onRecheck={handleRecheck}
        onRecheckPaused={handleRecheckPaused}
        onUpdateRequest={handleUpdateRequest}
      />
    );
  },
);
