import { open } from "@tauri-apps/plugin-dialog";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import { Input } from "@/components/ui/input.component";
import { PICKER_ELAPSED_TICK_MS } from "@/config/system/common.config";
import { useI18n } from "@/hooks/i18n.hook";
import { createInterval } from "@hullperse/hp_utils/interval";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { duplicateOfMagnet } from "@/lib/core/anilist/duplicate.utils";
import { torrentFileIcon } from "@/lib/core/ui/file.icon.utils";
import { groupFilesByDirectory } from "@/lib/torrent/torrent.tree.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { formatElapsed } from "@/lib/core/text/time.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { PickerTorrent, TorrentInfo } from "@/types/torrent/torrent";

import { DuplicateNotice } from "@/routes/components/search/default/duplicate.notice.picker";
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
    sequential?: boolean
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
    () => new Set(torrent?.files.filter((f) => f.selected).map((f) => f.index) ?? [])
  );
  const [elapsed, setElapsed] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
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
    [existingTorrents, torrent]
  );
  const downloadBlocked = isDownloadBlocked(
    isLoading || loading,
    saveDir,
    selected.size,
    duplicate
  );

  const selectedSize = torrent
    ? torrent.files.filter((f) => selected.has(f.index)).reduce((s, f) => s + f.size, 0)
    : 0;
  const totalSize = torrent ? torrent.files.reduce((s, f) => s + f.size, 0) : 0;
  const conflictingFiles = useMemo<Set<string>>(
    () => new Set(torrent?.conflictingFiles ?? []),
    [torrent]
  );

  const handleSetSequential = useCallback<(v: boolean) => void>(
    (v) => setSequential(v),
    [setSequential]
  );

  return (
    <Modal
      header={loading ? t("picker.loading.metadata") : (torrent?.name ?? t("picker.download"))}
      onClose={onCancel}
      className="w-3xl"
    >
      <renderParts.part1 torrent={torrent} loading={loading} duplicate={duplicate} />
      <renderParts.part2 loading={loading} elapsed={elapsed} t={t} onCancel={onCancel} allSelected={allSelected} handleToggleAll={handleToggleAll} selected={selected} torrent={torrent} selectedSize={selectedSize} totalSize={totalSize} fileOrder={fileOrder} toggleFolder={toggleFolder} conflictingFiles={conflictingFiles} toggleFile={toggleFile} parseTitlesSearch={parseTitlesSearch} saveDir={saveDir} handleBrowseFolder={handleBrowseFolder} browsing={browsing} sequential={sequential} handleSetSequential={handleSetSequential} handleConfirm={handleConfirm} downloadBlocked={downloadBlocked} isLoading={isLoading} />
    </Modal>
  );
}

export default TorrentFilePicker;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  torrent, loading, duplicate,
}: {
  torrent: import("@/types/torrent/torrent").PickerTorrent | null;
  loading: boolean;
  duplicate: import("@/types/torrent/torrent").TorrentInfo | null;
}) {
  return (
    <>{torrent?.seeders != null && !loading && (
        <div className="windows95-text flex items-center gap-1 px-1 text-xs">
          <span className="text-success font-bold">S:{torrent.seeders}</span>
        </div>
      )}
      <DuplicateNotice duplicate={duplicate} /></>
  );
}

function renderPart2({
  loading, elapsed, t, onCancel, allSelected, handleToggleAll, selected, torrent, selectedSize, totalSize, fileOrder, toggleFolder, conflictingFiles, toggleFile, parseTitlesSearch, saveDir, handleBrowseFolder, browsing, sequential, handleSetSequential, handleConfirm, downloadBlocked, isLoading,
}: {
  loading: boolean;
  elapsed: number;
  t: ReturnType<typeof useI18n>["t"];
  onCancel: () => void;
  allSelected: boolean;
  handleToggleAll: () => void;
  selected: Set<number>;
  torrent: import("@/types/torrent/torrent").PickerTorrent | null;
  selectedSize: number;
  totalSize: number;
  fileOrder: import("@/types/torrent/torrent").FileOrder;
  toggleFolder: (indices: number[]) => void;
  conflictingFiles: Set<string>;
  toggleFile: (index: number) => void;
  parseTitlesSearch: boolean;
  saveDir: string;
  handleBrowseFolder: () => Promise<void>;
  browsing: boolean;
  sequential: boolean;
  handleSetSequential: (v: boolean) => void;
  handleConfirm: () => Promise<void>;
  downloadBlocked: boolean;
  isLoading: boolean;
}) {
  return (
    loading ? (
        <section className="flex flex-col items-center justify-center gap-2 py-4">
          <SmallLoader />
          <span className="windows95-text text-hint">{formatElapsed(elapsed, t)}</span>
          <Button onClick={onCancel}>{t("common.cancel")}</Button>
        </section>
      ) : (
        <section className="flex h-full w-full flex-1 flex-col items-center gap-2 py-4">
          <div className="windows95-border flex h-64 w-full flex-col">
            <label className="windows95-text bg-primary border-b-muted flex cursor-pointer items-center gap-1 border-b px-1 py-0.5 select-none">
              <Checkbox
                checked={allSelected}
                onChange={handleToggleAll}
                aria-label={allSelected ? t("picker.deselect.all") : t("picker.select.all")}
              />
              {allSelected ? t("picker.deselect.all") : t("picker.select.all")}
              <span className="text-hint ml-auto text-xs tabular-nums">
                {t("picker.file.count", { count: selected.size })} /{" "}
                {t("picker.file.count", { count: torrent?.files.length ?? 0 })}
                {" - "}
                {formatBytes(selectedSize)} / {formatBytes(totalSize)}
              </span>
            </label>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {torrent &&
                groupFilesByDirectory(torrent.files, fileOrder).map((group) => {
                  const indices = group.files.map((file) => file.index);
                  const folderOn = indices.every((index) => selected.has(index));

                  return (
                    <div key={group.dir || "__root__"}>
                      {group.dir && (
                        <Button
                          variant="bare"
                          size="none"
                          onClick={() => toggleFolder(indices)}
                          aria-pressed={folderOn}
                          title={group.dir}
                          className="windows95-font hover:bg-surface flex w-full cursor-pointer items-center gap-1 px-1 py-0.5 text-left text-xs select-none"
                        >
                          <ImageComponent
                            src="/images/w2k_folder_closed.ico"
                            alt=""
                            className="size-4 shrink-0"
                          />
                          <span className="truncate font-bold">{group.dir}</span>
                          <span className="text-hint ml-auto tabular-nums">
                            {formatBytes(group.files.reduce((s, f) => s + f.size, 0))}
                          </span>
                        </Button>
                      )}
                      {group.files.map((item) => {
                        const conflict = conflictingFiles.has(item.name);
                        const picked = selected.has(item.index);

                        return (
                          <label
                            key={item.index}
                            aria-selected={picked}
                            className="windows95-text hover:bg-surface windows95-border flex w-full cursor-pointer items-center gap-1 border-t px-1 py-0.5 select-none odd:bg-black/5"
                          >
                            <Checkbox
                              checked={picked}
                              onChange={() => toggleFile(item.index)}
                              className="shrink-0"
                              aria-label={item.displayName}
                            />
                            <ImageComponent
                              src={`/images/${torrentFileIcon(item.name)}`}
                              alt=""
                              className="size-4 shrink-0"
                            />
                            <span
                              className="windows95-text flex-1 truncate text-xs"
                              title={item.displayName}
                            >
                              {parseTitlesSearch
                                ? formatParsedTitle(item.displayName, t)
                                : item.displayName}
                            </span>
                            <span className="text-hint shrink-0 text-xs tabular-nums">
                              {formatBytes(item.size)}
                            </span>
                            {conflict && (
                              <span className="text-destructive shrink-0 text-xs">
                                {t("picker.exists")}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="flex w-full items-center gap-1">
            <span className="windows95-text shrink-0">{t("picker.folder")}</span>
            <Input className="flex-1" value={saveDir} readOnly />
            <Button onClick={handleBrowseFolder} disabled={browsing || loading}>
              {t("picker.browse")}
            </Button>
          </div>

          <div className="flex w-full items-center justify-between">
            <label className="windows95-text flex cursor-pointer items-center gap-1 select-none">
              <Checkbox checked={sequential} onChange={handleSetSequential} />
              {t("picker.sequential")}
            </label>
            <div className="flex gap-1">
              <Button onClick={onCancel}>{t("common.cancel")}</Button>
              <Button onClick={handleConfirm} disabled={downloadBlocked} loading={isLoading}>
                {t("picker.download")}
              </Button>
            </div>
          </div>
        </section>
      )
  );
}
