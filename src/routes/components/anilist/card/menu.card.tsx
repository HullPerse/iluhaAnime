import { useState, type ReactNode } from "react";
import ContextMenu from "@/components/shared/contextMenu.component";
import { ConfirmDialog } from "@/components/shared/confirm.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useMediaMenu } from "@/hooks/anilist/mediaMenu.hook";
import { mediaMenuEntries } from "@/routes/components/anilist/card/entries.card";
import { MenuValueEditor } from "@/routes/components/anilist/card/editor.card";
import type { MenuEditor, MenuMedia } from "@/types/anilist/mediaMenu";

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
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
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
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            data.change({ kind: "delete" });
          }}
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
          onClose={() => setEditor(null)}
          onSave={(patch) => data.change({ kind: "save", patch })}
        />
      )}
    </>
  );
}
