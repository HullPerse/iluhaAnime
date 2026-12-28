import { Clipboard, Download, ExternalLink, Link2, Magnet } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { Anime } from "@/types/torrent/torrent";

import { ActionSeparator } from "./actions/separator.actions";

function TorrentActions({
  item,
  busy,
  onCopyMagnet,
  onCopyLink,
  onOpenMagnet,
  onDownload,
  onOpenOriginal,
  label,
}: {
  item: Anime;
  busy: boolean;
  onCopyMagnet: (item: Anime) => void;
  onCopyLink?: (item: Anime) => void;
  onOpenMagnet: (item: Anime) => void;
  onDownload: (item: Anime) => void;
  onOpenOriginal?: () => void;
  label: string;
}) {
  const { t } = useI18n();

  return (
    <div
      className="windows95-border bg-surface flex flex-wrap items-center gap-1 p-1"
      role="toolbar"
      aria-label={label}
    >
      <Button
        size="icon"
        onClick={() => onCopyMagnet(item)}
        disabled={busy}
        hint={t("search.details.copy")}
      >
        <Clipboard className="size-3" />
      </Button>
      <Button
        size="icon"
        onClick={() => onOpenMagnet(item)}
        disabled={busy}
        hint={t("search.magnet")}
      >
        <Magnet className="size-3" />
      </Button>
      <Button
        size="icon"
        onClick={() => onDownload(item)}
        disabled={busy}
        hint={t("search.download")}
      >
        <Download className="size-3" />
      </Button>
      {onCopyLink && (
        <Button
          size="icon"
          onClick={() => onCopyLink(item)}
          disabled={busy}
          hint={t("torrent.copy.link")}
        >
          <Link2 className="size-3" />
        </Button>
      )}
      {onOpenOriginal && (
        <>
          <ActionSeparator />
          <Button size="icon" onClick={onOpenOriginal} hint={t("search.details.original")}>
            <ExternalLink className="size-3" />
          </Button>
        </>
      )}
    </div>
  );
}

export default TorrentActions;
