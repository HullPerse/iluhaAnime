import { Eye, EyeOff, FolderOpen, HardDrive } from "lucide-react";

import Modal from "@/components/shared/modal.component";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { VisibilityPlayerProps as Props } from "@/types/player/player";

function PlayerVisibilityModal({
  folders,
  torrents,
  onUnhideFolder,
  onUnhideTorrent,
  onClose,
}: Props) {
  const { t } = useI18n();
  const isEmpty = folders.length === 0 && torrents.length === 0;

  return (
    <Modal header={t("player.visibility.title")} onClose={onClose} width="sm">
      <div className="flex max-h-[min(32rem,65vh)] flex-col gap-2 overflow-y-auto">
        {isEmpty && (
          <EmptyState icon={EyeOff} title={t("player.visibility.empty")} className="p-3" />
        )}

        {folders.length > 0 && (
          <section className="windows95-border bg-primary">
            <header className="bg-secondary text-title-text flex items-center gap-1 px-1 py-0.5">
              <FolderOpen className="size-3" />
              <span className="windows95-font text-xs font-bold">
                {t("player.visibility.folders")}
              </span>
            </header>
            <div className="p-1">
              {folders.map((folder) => (
                <div
                  key={folder.path}
                  className="border-muted/30 flex items-center gap-1 border-b py-1 last:border-0"
                >
                  <FolderOpen className="size-4 shrink-0" />
                  <span
                    className="windows95-text min-w-0 flex-1 truncate text-xs"
                    title={folder.path}
                  >
                    {folder.name}
                  </span>
                  <Button
                    size="icon"
                    className="size-5 shrink-0"
                    hint={t("player.visibility.unhide")}
                    onClick={() => onUnhideFolder(folder.path)}
                  >
                    <Eye className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}

        {torrents.length > 0 && (
          <section className="windows95-border bg-primary">
            <header className="bg-secondary text-title-text flex items-center gap-1 px-1 py-0.5">
              <HardDrive className="size-3" />
              <span className="windows95-font text-xs font-bold">
                {t("player.visibility.torrents")}
              </span>
            </header>
            <div className="p-1">
              {torrents.map((torrent) => (
                <div
                  key={torrent.infoHash}
                  className="border-muted/30 flex items-center gap-1 border-b py-1 last:border-0"
                >
                  <HardDrive className="size-4 shrink-0" />
                  <span
                    className="windows95-text min-w-0 flex-1 truncate text-xs"
                    title={torrent.infoHash}
                  >
                    {torrent.name}
                  </span>
                  <Button
                    size="icon"
                    className="size-5 shrink-0"
                    hint={t("player.visibility.unhide")}
                    onClick={() => onUnhideTorrent(torrent.infoHash)}
                  >
                    <Eye className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}

export default PlayerVisibilityModal;
