import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDown,
  Pause,
  Play,
  Search,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { torrentApi } from "@/api/torrent.api";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { useSetTorrentAlias } from "@/hooks/torrent/queries.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { TorrentItemProps } from "@/types/torrent/torrent";

export function TorrentHeader({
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
  onPeers,
  onDelete,
  dragHandle,
}: Pick<
  TorrentItemProps,
  | "item"
  | "selected"
  | "onSelectChange"
  | "queue"
  | "onPause"
  | "onResume"
  | "onSeedChange"
  | "onSetSequential"
  | "onRecheck"
> & {
  isLive: boolean;
  isPaused: boolean;
  busy: boolean;
  onPeers: () => void;
  onDelete: () => void;
  dragHandle?: ReactNode;
}) {
  const { t } = useI18n();
  const pauseTitle = useKeybindTitle(t("torrent.pause"), "torrent.pause.resume");
  const resumeTitle = useKeybindTitle(t("torrent.resume"), "torrent.pause.resume");
  const [editing, setEditing] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>("");
  const aliasMutation = useSetTorrentAlias();

  const commitAlias = (value: string | null) => {
    if (!editing) return;
    setEditing(false);
    const trimmed = value?.trim() ?? "";

    if (trimmed === item.name) return;
    aliasMutation.mutate({
      id: item.id,
      alias: trimmed ? trimmed : null,
      infoHash: item.info_hash,
    });
  };

  const exportFile = async () => {
    const target = await saveDialog({
      defaultPath: `${item.name}.torrent`,
      filters: [{ name: "Torrent", extensions: ["torrent"] }],
    });

    if (!target) return;
    const [, error] = await attempt(torrentApi.exportTorrentFile(item.id, target, item.info_hash));

    if (error) showError(t("torrent.export.error"), formatErrorDetail(error));
  };

  const copyText = (label: string, value: string) => {
    ignore(
      attempt(writeText(value)).then(([, error]) => {
        if (error) showError(label, formatErrorDetail(error));

        return null;
      }),
    );
  };

  return (
    <section className="flex flex-row items-center justify-between">
      <renderParts.part3
        selected={selected}
        onSelectChange={onSelectChange}
        t={t}
        editing={editing}
        draft={draft}
        setDraft={setDraft}
        commitAlias={commitAlias}
        setEditing={setEditing}
        item={item}
        busy={busy}
        aliasMutation={aliasMutation}
      />
      <renderParts.part4
        dragHandle={dragHandle}
        queue={queue}
        t={t}
        busy={busy}
        item={item}
        isLive={isLive}
        onSeedChange={onSeedChange}
        pauseTitle={pauseTitle}
        onPause={onPause}
        isPaused={isPaused}
        resumeTitle={resumeTitle}
        onResume={onResume}
        onSetSequential={onSetSequential}
        onRecheck={onRecheck}
        copyText={copyText}
        exportFile={exportFile}
        onPeers={onPeers}
        onDelete={onDelete}
      />
    </section>
  );
}

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
  dragHandle,
  queue,
  t,
  busy,
  item,
  isLive,
  onSeedChange,
  pauseTitle,
  onPause,
  isPaused,
  resumeTitle,
  onResume,
  onSetSequential,
  onRecheck,
}: {
  dragHandle: React.ReactNode;
  queue: { index: number; total: number; onMove: (delta: -1 | 1) => void } | null;
  t: ReturnType<typeof useI18n>["t"];
  busy: boolean;
  item: import("@/types/torrent/torrent").TorrentInfo;
  isLive: boolean;
  onSeedChange: (enabled: boolean) => void;
  pauseTitle: string;
  onPause: () => void;
  isPaused: boolean;
  resumeTitle: string;
  onResume: () => void;
  onSetSequential: (enabled: boolean) => void;
  onRecheck: () => void;
}) {
  return (
    <>
      {dragHandle}
      {queue && (
        <>
          <Button
            hint={t("torrent.queue.up")}
            size="icon"
            className="size-6"
            disabled={busy || queue.index <= 0}
            onClick={() => queue.onMove(-1)}
          >
            <ChevronUp className="size-4" />
          </Button>
          <Button
            hint={t("torrent.queue.down")}
            size="icon"
            className="size-6"
            disabled={busy || queue.index >= queue.total - 1}
            onClick={() => queue.onMove(1)}
          >
            <ChevronDown className="size-4" />
          </Button>
        </>
      )}{" "}
      {item.finished ? (
        <label className="flex cursor-pointer items-center gap-0.5 select-none">
          <Checkbox checked={isLive} onChange={onSeedChange} className="size-3" />
          <span className="windows95-text text-xs">{t("torrent.seed")}</span>
        </label>
      ) : (
        <>
          {isLive ? (
            <Button
              title={pauseTitle}
              aria-label={t("torrent.pause")}
              size="icon"
              className="size-6"
              onClick={onPause}
              disabled={busy}
            >
              <Pause className="size-4" />
            </Button>
          ) : isPaused ? (
            <Button
              title={resumeTitle}
              aria-label={t("torrent.resume")}
              size="icon"
              className="size-6"
              onClick={onResume}
              disabled={busy}
            >
              <Play />
            </Button>
          ) : (
            <Button hint={t("torrent.pause")} size="icon" className="size-6" disabled>
              <Pause className="size-4" />
            </Button>
          )}
        </>
      )}
      {item.save_dir && (
        <Button
          hint={t("torrent.open.folder")}
          size="icon"
          className="size-6"
          onClick={() => openPath(item.save_dir)}
        >
          <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4" />
        </Button>
      )}
      <Button
        title={t("torrent.sequential")}
        aria-label={t("torrent.sequential")}
        className="windows95-font flex size-6 items-center justify-center text-xs"
        variant={item.sequential_download ? "default" : "outline"}
        onClick={() => onSetSequential(!item.sequential_download)}
      >
        {item.sequential_download && <Check className="size-4" />}
      </Button>
      <Button
        hint={t("torrent.recheck")}
        size="icon"
        className="size-6"
        onClick={(e) => {
          e.stopPropagation();
          onRecheck();
        }}
      >
        <Search className="size-4" />
      </Button>
    </>
  );
}

function renderPart2({
  t,
  copyText,
  item,
  exportFile,
  onPeers,
  onDelete,
}: {
  t: ReturnType<typeof useI18n>["t"];
  copyText: (label: string, value: string) => void;
  item: import("@/types/torrent/torrent").TorrentInfo;
  exportFile: () => Promise<void>;
  onPeers: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <Button
        hint={t("torrent.copy.magnet")}
        size="icon"
        className="size-6"
        onClick={(e) => {
          e.stopPropagation();
          copyText(t("torrent.copy.magnet"), `magnet:?xt=urn:btih:${item.info_hash}`);
        }}
      >
        <Copy className="size-4" />
      </Button>
      <Button
        hint={t("torrent.copy.infohash")}
        size="icon"
        className="size-6"
        onClick={(e) => {
          e.stopPropagation();
          copyText(t("torrent.copy.infohash"), item.info_hash);
        }}
      >
        <span className="windows95-font text-xs font-bold">#</span>
      </Button>
      <Button
        hint={t("torrent.export.file")}
        size="icon"
        className="size-6"
        onClick={(e) => {
          e.stopPropagation();
          ignore(exportFile());
        }}
      >
        <FileDown className="size-4" />
      </Button>
      <Button
        hint={t("torrent.peers.open")}
        size="icon"
        className="size-6"
        onClick={(e) => {
          e.stopPropagation();
          onPeers();
        }}
      >
        <Users className="size-4" />
      </Button>
      <Button
        variant="error"
        hint={t("torrent.delete")}
        size="icon"
        className="size-6"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
      >
        <ImageComponent src="/images/w2k_dustbin.ico" alt="" className="size-4" />
      </Button>
    </>
  );
}

function renderPart3({
  selected,
  onSelectChange,
  t,
  editing,
  draft,
  setDraft,
  commitAlias,
  setEditing,
  item,
  busy,
  aliasMutation,
}: {
  selected: boolean;
  onSelectChange: (selected: boolean) => void;
  t: ReturnType<typeof useI18n>["t"];
  editing: boolean;
  draft: string;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  commitAlias: (value: string | null) => void;
  setEditing: React.Dispatch<React.SetStateAction<boolean>>;
  item: import("@/types/torrent/torrent").TorrentInfo;
  busy: boolean;
  aliasMutation: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    void,
    Error,
    { id: number; alias: string | null; infoHash?: string | undefined },
    { previous: import("@/types/torrent/torrent").TorrentInfo[] | undefined }
  >;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <Checkbox
        checked={selected}
        onChange={onSelectChange}
        aria-label={t("torrent.select")}
        className="size-3.5"
      />
      {editing ? (
        <Input
          value={draft}
          maxLength={200}
          aria-label={t("torrent.rename")}
          className="h-6 min-w-0 flex-1 text-xs"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;

            if (event.key === "Enter") commitAlias(draft);
            else if (event.key === "Escape") setEditing(false);
          }}
          onBlur={() => commitAlias(draft)}
        />
      ) : (
        <Button
          variant="bare"
          size="none"
          className="windows95-font focus-visible:outline-text min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-xs leading-tight font-bold focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
          title={item.name}
          disabled={busy || aliasMutation.isPending}
          onClick={() => {
            setDraft(item.name);
            setEditing(true);
          }}
        >
          {item.name}
        </Button>
      )}
      {editing && (
        <Button
          hint={t("torrent.rename.clear")}
          size="icon"
          className="size-6 shrink-0"
          disabled={aliasMutation.isPending}
          onClick={() => commitAlias(null)}
        >
          <X className="size-4" />
        </Button>
      )}
    </div>
  );
}

function renderPart4({
  dragHandle,
  queue,
  t,
  busy,
  item,
  isLive,
  onSeedChange,
  pauseTitle,
  onPause,
  isPaused,
  resumeTitle,
  onResume,
  onSetSequential,
  onRecheck,
  copyText,
  exportFile,
  onPeers,
  onDelete,
}: {
  dragHandle: React.ReactNode;
  queue: { index: number; total: number; onMove: (delta: -1 | 1) => void } | null;
  t: ReturnType<typeof useI18n>["t"];
  busy: boolean;
  item: import("@/types/torrent/torrent").TorrentInfo;
  isLive: boolean;
  onSeedChange: (enabled: boolean) => void;
  pauseTitle: string;
  onPause: () => void;
  isPaused: boolean;
  resumeTitle: string;
  onResume: () => void;
  onSetSequential: (enabled: boolean) => void;
  onRecheck: () => void;
  copyText: (label: string, value: string) => void;
  exportFile: () => Promise<void>;
  onPeers: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-row items-center gap-1">
      <renderParts.part1
        dragHandle={dragHandle}
        queue={queue}
        t={t}
        busy={busy}
        item={item}
        isLive={isLive}
        onSeedChange={onSeedChange}
        pauseTitle={pauseTitle}
        onPause={onPause}
        isPaused={isPaused}
        resumeTitle={resumeTitle}
        onResume={onResume}
        onSetSequential={onSetSequential}
        onRecheck={onRecheck}
      />
      <renderParts.part2
        t={t}
        copyText={copyText}
        item={item}
        exportFile={exportFile}
        onPeers={onPeers}
        onDelete={onDelete}
      />
    </div>
  );
}
