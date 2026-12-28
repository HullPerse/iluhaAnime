import { useCallback, useState, type ReactNode } from "react";
import ContextMenu from "@/components/shared/context.menu.component";
import { ConfirmDialog } from "@/components/shared/confirm.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useMediaMenu } from "@/hooks/anilist/media.menu.hook";
import { mediaMenuEntries } from "@/lib/anilist/media.menu.utils";
import { MenuValueEditor } from "@/routes/components/anilist/card/editor.card";
import type { MenuEditor, MenuMedia } from "@/types/anilist/media.menu";

export function AniListMediaMenu({
  media,
  onOpen,
  children,
}: {
  media: MenuMedia;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState<boolean>(false);
  const [confirm, setConfirm] = useState<boolean>(false);
  const [editor, setEditor] = useState<MenuEditor | null>(null);
  const data = useMediaMenu(media, open || confirm || editor !== null);
  const entries = open
    ? mediaMenuEntries({
        ...data,
        media,
        onOpen,
        t,
        save: (patch) => data.change({ kind: "save", patch }),
        edit: setEditor,
        toggleFavourite: () => data.change({ kind: "favourite" }),
        confirmDelete: () => setConfirm(true),
      })
    : [];

  const handleSetConfirm = useCallback<() => void>(() => setConfirm(false), [setConfirm]);
  const handleConfirm = useCallback<() => void>(() => {
    setConfirm(false);
    data.change({ kind: "delete" });
  }, [setConfirm, data]);
  const handleSetEditor = useCallback<() => void>(() => setEditor(null), [setEditor]);

  return (
    <>
      <ContextMenu entries={entries} open={open} onOpenChange={setOpen}>
        {children}
      </ContextMenu>
      {confirm && (
        <ConfirmDialog
          open
          title={t("anilist.menu.delete")}
          message={t("anilist.menu.delete.confirm", { title: media.title })}
          confirmLabel={t("anilist.controls.delete")}
          variant="destructive"
          onCancel={handleSetConfirm}
          onConfirm={handleConfirm}
        />
      )}
      {editor && (
        <MenuValueEditor
          field={editor}
          entry={data.entry}
          format={data.format}
          total={data.total}
          volumes={media.volumes}
          disabled={data.disabled}
          onClose={handleSetEditor}
          onSave={(patch) => data.change({ kind: "save", patch })}
        />
      )}
    </>
  );
}
