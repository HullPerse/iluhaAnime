import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { duplicateOfMagnet } from "@/lib/core/anilist/duplicate.utils";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { usePickerElapsed } from "@/hooks/search/picker/elapsed.hook";
import { settingsAtoms } from "@/store/settings.store";
import type { PickerSafetyReport } from "@/types/torrent/picker";
import type { PickerTorrent, TorrentInfo } from "@/types/torrent/torrent";

import PickerBody from "@/routes/components/search/default/body.picker";
import PickerStatus from "@/routes/components/search/default/status.picker";
import {
  analyzePickerSafety,
  isDownloadBlocked,
  recommendedSelection,
} from "@/lib/torrent/picker.utils";

const NO_EXISTING_TORRENTS: readonly TorrentInfo[] = [];

function toggleSelection(selected: Set<number>, indices: readonly number[]): Set<number> {
  const next = new Set(selected);
  const allSelected = indices.every((index) => next.has(index));

  for (const index of indices) {
    if (allSelected) next.delete(index);
    else next.add(index);
  }

  return next;
}

function TorrentFilePicker({
  torrent,
  defaultSaveDir,
  onConfirm,
  onCancel,
  loading = false,
  existingTorrents = NO_EXISTING_TORRENTS,
}: {
  torrent: PickerTorrent | null;
  defaultSaveDir: string;
  onConfirm: (
    selectedIndices: number[],
    saveDir: string,
    subFolder: string | undefined,
    sequential?: boolean,
  ) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
  existingTorrents?: readonly TorrentInfo[];
}) {
  const { t } = useI18n();
  const parseTitlesSearch = useCell(settingsAtoms.parseTitlesSearch);
  const fileOrder = useCell(settingsAtoms.fileOrder);
  const [saveDir, setSaveDir] = useState<string>(defaultSaveDir);
  const [browsing, setBrowsing] = useState<boolean>(false);
  const [sequential, setSequential] = useState<boolean>(false);
  const safety = useMemo<PickerSafetyReport>(
    () => analyzePickerSafety(torrent?.files ?? []),
    [torrent],
  );
  const dangerIndices = useMemo<Set<number>>(() => new Set(safety.dangerIndices), [safety]);
  const initializedTorrentRef = useRef<PickerTorrent | null>(null);
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(torrent ? recommendedSelection(torrent.files) : []),
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const elapsed = usePickerElapsed(loading);

  useEffect(() => {
    if (!torrent || initializedTorrentRef.current === torrent) return;
    initializedTorrentRef.current = torrent;
    setSelected(new Set(recommendedSelection(torrent.files)));
  }, [torrent]);

  const toggleFile = useCallback<(index: number) => void>(
    (index: number) => {
      if (dangerIndices.has(index)) return;
      setSelected((prev) => toggleSelection(prev, [index]));
    },
    [dangerIndices],
  );

  const selectableIndices = useMemo<number[]>(
    () =>
      torrent?.files.filter((file) => !dangerIndices.has(file.index)).map((file) => file.index) ??
      [],
    [torrent, dangerIndices],
  );
  const allSelected =
    selectableIndices.length > 0 && selectableIndices.every((index) => selected.has(index));

  const handleToggleAll = useCallback<() => void>(() => {
    if (!torrent) return;
    setSelected(allSelected ? new Set() : new Set(selectableIndices));
  }, [torrent, allSelected, selectableIndices]);

  const toggleFolder = useCallback<(indices: number[]) => void>(
    (indices: number[]) => {
      const allowed = indices.filter((index) => !dangerIndices.has(index));

      if (allowed.length === 0) return;
      setSelected((prev) => toggleSelection(prev, allowed));
    },
    [dangerIndices],
  );

  const handleBrowseFolder = useCallback<() => Promise<void>>(async () => {
    setBrowsing(true);
    const [dir, error] = await attempt(
      open({
        directory: true,
        title: t("picker.select.folder"),
      }),
    );

    setBrowsing(false);

    if (error) {
      showError(t("common.error"), formatErrorDetail(error));

      return;
    }

    if (dir) setSaveDir(dir);
  }, [t]);

  const handleConfirm = useCallback<() => Promise<void>>(async () => {
    if (!torrent) return;
    setIsLoading(true);
    await (async () => {
      const subFolder = torrent.hasCommonFolder ? undefined : torrent.name;
      const confirmedIndices = [...selected].filter((index) => !dangerIndices.has(index));
      const [, error] = await attempt(onConfirm(confirmedIndices, saveDir, subFolder, sequential));

      if (error) showError(t("common.error"), formatErrorDetail(error));
    })().finally(() => {
      setIsLoading(false);
    });
  }, [torrent, selected, dangerIndices, saveDir, sequential, onConfirm, t]);

  const duplicate = useMemo<TorrentInfo | null>(
    () => duplicateOfMagnet(existingTorrents, torrent?.magnet),
    [existingTorrents, torrent],
  );
  const downloadBlocked = isDownloadBlocked(
    isLoading || loading,
    saveDir,
    selected.size,
    duplicate,
  );
  const selectedSize = torrent
    ? torrent.files.filter((f) => selected.has(f.index)).reduce((s, f) => s + f.size, 0)
    : 0;
  const totalSize = torrent ? torrent.files.reduce((s, f) => s + f.size, 0) : 0;
  const conflictingFiles = useMemo<Set<string>>(
    () => new Set(torrent?.conflictingFiles ?? []),
    [torrent],
  );

  return (
    <Modal
      header={loading ? t("picker.loading.metadata") : (torrent?.name ?? t("picker.download"))}
      onClose={onCancel}
      className="w-3xl"
    >
      <PickerStatus torrent={torrent} loading={loading} duplicate={duplicate} />
      <PickerBody
        loading={loading}
        elapsed={elapsed}
        t={t}
        onCancel={onCancel}
        allSelected={allSelected}
        handleToggleAll={handleToggleAll}
        selected={selected}
        torrent={torrent}
        safety={safety}
        selectedSize={selectedSize}
        totalSize={totalSize}
        fileOrder={fileOrder}
        toggleFolder={toggleFolder}
        conflictingFiles={conflictingFiles}
        toggleFile={toggleFile}
        parseTitlesSearch={parseTitlesSearch}
        saveDir={saveDir}
        handleBrowseFolder={handleBrowseFolder}
        browsing={browsing}
        sequential={sequential}
        handleSetSequential={setSequential}
        handleConfirm={handleConfirm}
        downloadBlocked={downloadBlocked}
        isLoading={isLoading}
      />
    </Modal>
  );
}

export default TorrentFilePicker;
