import type { Dispatch, SetStateAction } from "react";

import ContextMenu from "@/components/shared/context.menu.component";
import Modal from "@/components/shared/modal.component";
import ImageComponent from "@/components/ui/image.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { NewsReaderMode } from "@/types/news/news";
import type { ContextMenuEntry } from "@/types/ui/context.menu";

function NewsImageModal({
  mode,
  setMode,
  onClose,
  back,
  t,
  imageMenuEntries,
}: {
  mode: Extract<NewsReaderMode, { kind: "image" }>;
  setMode: Dispatch<SetStateAction<NewsReaderMode>>;
  onClose: () => void;
  back: () => void;
  t: ReturnType<typeof useI18n>["t"];
  imageMenuEntries: ContextMenuEntry[];
}) {
  const step = (delta: number) => () =>
    setMode((prev) =>
      prev.kind !== "image"
        ? prev
        : {
            ...prev,
            index: (prev.index + delta + prev.images.length) % prev.images.length,
          },
    );
  const current = mode.images.at(mode.index) ?? "";

  return (
    <Modal
      header={t("news.images")}
      onClose={onClose}
      onBack={back}
      pager={
        mode.images.length > 1
          ? {
              index: mode.index,
              total: mode.images.length,
              label: t("news.images"),
              onPrevious: step(-1),
              onNext: step(1),
            }
          : undefined
      }
      width="2xl"
    >
      <ContextMenu entries={imageMenuEntries}>
        <div className="windows95-border h-[62vh] w-full overflow-auto bg-black/20">
          <ImageComponent
            key={current}
            src={current}
            alt=""
            className="h-full w-full"
            type="contain"
          />
        </div>
      </ContextMenu>
    </Modal>
  );
}

export default NewsImageModal;
