import type { Target } from "@/types/player/file.selection";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, Trash2 } from "lucide-react";
import { useCallback, useState, type MouseEvent } from "react";
import * as z from "zod/mini";

import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { formatErrorDetail, showError } from "@/lib/core/ui/notification.utils";
import type { ContextMenuEntry } from "@/types/ui/context.menu";

const failuresSchema = z.array(z.object({ path: z.string(), error: z.string() }));

const keyFor = (file: Target) => (file.index === undefined ? file.path : `torrent:${file.index}`);

export function usePlayerFileSelect(
  scope: ({ folder: string } | { id: number; infoHash: string }) | null,
) {
  const [selected, setSelected] = useState<ReadonlyMap<string, Target>>(new Map());
  const [confirm, setConfirm] = useState<Target[] | null>(null);
  const { t } = useI18n();
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (files: Target[]) => {
      if (!scope) throw new Error("missing player file scope");

      return "folder" in scope
        ? invokeValidated("recycle_player_folder_files", failuresSchema, {
            folder: scope.folder,
            paths: files.map((file) => file.path),
          })
        : invokeValidated("recycle_player_torrent_files", failuresSchema, {
            id: scope.id,
            infoHash: scope.infoHash,
            indices: files.flatMap((file) => (file.index === undefined ? [] : [file.index])),
            extras: files.flatMap((file) => (file.index === undefined ? [file.path] : [])),
          });
    },
    onSuccess: (failures) => {
      if (failures.length > 0) {
        showError(
          t("player.files.recycle.failed"),
          failures.map(({ path, error }) => `${path}: ${error}`).join("\n"),
        );
      }

      setSelected(new Map());
    },
    onError: (error) => showError(t("player.files.recycle.failed"), formatErrorDetail(error)),
    onSettled: async () => {
      if (!scope || "folder" in scope) return;
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.torrents() }),
        client.invalidateQueries({ queryKey: queryKeys.torrentFiles(scope.id) }),
        client.invalidateQueries({ queryKey: queryKeys.torrentFiles(scope.id, true) }),
        client.invalidateQueries({ queryKey: queryKeys.extraFilesScope() }),
      ]);
    },
  });

  const { isPending: busy } = mutation;
  const enabled = scope !== null;
  const toggle = useCallback<(file: Target) => void>(
    (file: Target) => {
      if (busy) return;
      setSelected((previous) => {
        const next = new Map(previous);
        const key = keyFor(file);

        if (next.has(key)) next.delete(key);
        else next.set(key, file);

        return next;
      });
    },
    [busy],
  );

  const row = useCallback<
    (file: Target | null) =>
      | {
          entries: ContextMenuEntry[];
          checked: boolean | undefined;
          handleToggle: () => void;
          onClick: (event: MouseEvent<HTMLElement>) => void;
        }
      | undefined
  >(
    (file: Target | null) => {
      if (!enabled || !file) return undefined;
      const entries: ContextMenuEntry[] = [
        { kind: "separator", id: "file-selection" },
        {
          kind: "item",
          id: "select-file",
          label: "player.files.select",
          icon: CheckSquare,
          checked: selected.has(keyFor(file)),
          disabled: busy,
          onSelect: () => toggle(file),
        },
        {
          kind: "item",
          id: "delete-file",
          label: "player.files.delete",
          icon: Trash2,
          variant: "destructive",
          disabled: busy,
          onSelect: () => setConfirm([file]),
        },
      ];

      return {
        entries,
        checked: selected.size > 0 ? selected.has(keyFor(file)) : undefined,
        handleToggle: () => toggle(file),
        onClick: (event: MouseEvent<HTMLElement>) => {
          const condition =
            selected.size === 0 ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey ||
            (event.target instanceof Element &&
              event.target.closest('button, input, [role="checkbox"]'));

          if (condition) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus();
          toggle(file);
        },
      };
    },
    [busy, enabled, selected, toggle],
  );

  return {
    row,
    requestOne: (file: Target) => {
      if (!mutation.isPending) setConfirm([file]);
    },
    count: selected.size,
    busy: mutation.isPending,
    confirm,
    handleRequest: () => setConfirm([...selected.values()]),
    handleClear: () => setSelected(new Map()),
    handleCancel: () => setConfirm(null),
    handleSubmit: () => {
      if (!confirm?.length || mutation.isPending) return;
      setConfirm(null);
      mutation.mutate(confirm);
    },
  };
}
