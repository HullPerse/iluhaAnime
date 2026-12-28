import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import * as z from "zod/mini";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { removeSeedPreference } from "@/store/cache.store";
import type { PlayerTorrentMove } from "@/types/core/category";

function MoveTorrent({ move, onClose }: { move: PlayerTorrentMove; onClose: () => void }) {
  const { t } = useI18n();
  const client = useQueryClient();
  const [remove, setRemove] = useState<boolean>(false);
  const id = move.torrent.torrentId;
  const params = { id, infoHash: move.torrent.infoHash, folder: move.folder };
  const preview = useAppQuery("static", {
    queryKey: ["player-torrent-move", params],
    queryFn: () => invokeValidated("preview_player_torrent_move", z.string(), params),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const mutation = useMutation({
    mutationFn: (remove: boolean) =>
      invokeTyped<null>("move_player_torrent", { ...params, remove, destination: preview.data }),
    onSuccess: (_, remove) => {
      if (remove) removeSeedPreference(id);
    },
    onSettled: async (_, error) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.torrents() }),
        client.invalidateQueries({ queryKey: queryKeys.torrentFiles(id) }),
        client.invalidateQueries({ queryKey: queryKeys.torrentFiles(id, true) }),
        client.invalidateQueries({ queryKey: queryKeys.extraFilesScope() }),
      ]);

      if (!error) onClose();
    },
  });
  const error = mutation.error ?? preview.error;
  const busy = mutation.isPending;

  const handlecanClose = useCallback<() => boolean>(() => !busy, [busy]);
  const handleClose = useCallback<() => void>(() => {
    if (!busy) onClose();
  }, [busy, onClose]);
  const handleMutate = (): void => mutation.mutate(remove);

  return (
    <Modal
      header={t("player.files.move.title")}
      canClose={handlecanClose}
      onClose={handleClose}
      className="w-xl"
    >
      <div className="flex flex-col gap-2">
        <p className="windows95-text break-all">{move.torrent.name}</p>
        <p className="windows95-text break-all">{preview.data ?? move.folder}</p>
        {error && (
          <p role="alert" className="text-error break-words whitespace-pre-wrap">
            {t("player.files.move.failed")}
            <br />
            {formatErrorDetail(error)}
          </p>
        )}
        {(preview.isFetching || busy) && (
          <p role="status">
            {t(busy ? "player.files.move.running" : "player.files.move.checking")}
          </p>
        )}
        <label className="windows95-text flex items-center gap-1">
          <Checkbox
            checked={remove}
            onChange={setRemove}
            disabled={busy}
            aria-label={t("player.files.move.remove")}
          />
          {t("player.files.move.remove")}
        </label>
        <div className="ml-auto flex gap-1">
          <Button disabled={busy} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!preview.data || preview.isFetching || busy || mutation.isError}
            onClick={handleMutate}
          >
            {t("player.files.move.confirm")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default MoveTorrent;
