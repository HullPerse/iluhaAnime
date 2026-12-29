import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useMemo, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { duplicateOfMagnet } from "@/lib/core/anilist/duplicate.utils";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { usePickerElapsed } from "@/hooks/search/picker/elapsed.hook";
import { settingsAtoms } from "@/store/settings.store";
import type { PickerTorrent, TorrentInfo } from "@/types/torrent/torrent";

import PickerBody from "@/routes/components/search/default/body.picker";
import PickerStatus from "@/routes/components/search/default/status.picker";
import { isDownloadBlocked } from "@/lib/torrent/picker.utils";

const NO_EXISTING_TORRENTS: readonly TorrentInfo[] = [];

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
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(torrent?.files.filter((f) => f.selected).map((f) => f.index) ?? []),
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const elapsed = usePickerElapsed(loading);

  const toggleFile = useCallback<(index: number) => void>((index: number) => {
    setSelected((prev) => {
      const next = new Set(prev);

      if (next.has(index)) next.delete(index);
      else next.add(index);

      return next;
    });
  }, []);

  const handleToggleAll = useCallback<() => void>(() => {
    if (!torrent) return;
    setSelected((prev) => {
      if (prev.size === torrent.files.length) {
        return new Set();
      }

      return new Set(torrent.files.map((f) => f.index));
    });
  }, [torrent]);

  const toggleFolder = useCallback<(indices: number[]) => void>((indices: number[]) => {
    setSelected((prev) => {
      const next = new Set(prev);

      if (indices.every((index) => next.has(index))) {
        for (const index of indices) next.delete(index);
      } else {
        for (const index of indices) next.add(index);
      }

      return next;
    });
  }, []);

  const handleBrowseFolder = useCallback<() => Promise<void>>(async () => {
    setBrowsing(true);
    const dir = await open({
      directory: true,
      title: t("picker.select.folder"),
    });

    if (dir) setSaveDir(dir);
    setBrowsing(false);
  }, [t]);

  const handleConfirm = useCallback<() => Promise<void>>(async () => {
    if (!torrent) return;
    setIsLoading(true);
    await (async () => {
      const subFolder = torrent.hasCommonFolder ? undefined : torrent.name;
      const [, error] = await attempt(onConfirm([...selected], saveDir, subFolder, sequential));

      if (error) showError(t("common.error"), formatErrorDetail(error));
    })().finally(() => {
      setIsLoading(false);
    });
  }, [torrent, selected, saveDir, sequential, onConfirm, t]);

  const allSelected = torrent ? selected.size === torrent.files.length : false;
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
