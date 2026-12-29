import { cn } from "cn";
import { ChevronLeft, ChevronRight, Pencil, Trash } from "lucide-react";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { DitherUploadSlot } from "@/routes/components/search/modern/dither/placeholder.dither";
import type { UserImage } from "@/types/core/userimage";

function ImagePicker({
  loading,
  pageLoading,
  t,
  visibleImages,
  setSelected,
  selected,
  uploading,
  uploadName,
  setPage,
  page,
  lastPage,
  remove,
  isPlaceholderSelected,
  openPreview,
  previewBusy,
}: {
  loading: boolean;
  pageLoading: boolean;
  t: ReturnType<typeof useI18n>["t"];
  visibleImages: UserImage[];
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  selected: string | null;
  uploading: boolean;
  uploadName: string | null;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  page: number;
  lastPage: number;
  remove: () => Promise<void>;
  isPlaceholderSelected: boolean;
  openPreview: () => Promise<void>;
  previewBusy: boolean;
}) {
  return (
    <section className="border-secondary bg-win-highlight relative flex h-24 w-full flex-row border-2">
      <div className="flex flex-row items-center justify-center gap-1 p-1">
        {loading || pageLoading ? (
          <span className="windows95-text flex items-center gap-1 p-1 text-xs">
            <SmallLoader />
            {t("search.dither.loading")}
          </span>
        ) : (
          <>
            {visibleImages.map((image) => {
              return (
                <ImageComponent
                  key={image.id}
                  src={image.url}
                  alt={image.name}
                  title={image.name}
                  onClick={() => setSelected(image.id)}
                  className={cn(
                    "aspect-video h-22",
                    selected === image.id
                      ? "hover:cursor-default"
                      : "opacity-75 hover:cursor-pointer hover:opacity-100",
                  )}
                />
              );
            })}
            {uploading && uploadName && (
              <DitherUploadSlot fileName={uploadName} ariaLabel={t("search.dither.uploading")} />
            )}
          </>
        )}
      </div>
      <div className="absolute right-1 bottom-1 z-(--z-dialog) flex flex-row gap-1">
        <Button
          size="icon"
          className="size-6"
          hint={t("common.previous")}
          onClick={() => setPage((prev) => prev - 1)}
          disabled={page === 1}
        >
          <ChevronLeft />
        </Button>

        <Button
          size="icon"
          className="size-6"
          hint={t("common.next")}
          onClick={() => setPage((prev) => prev + 1)}
          disabled={page === lastPage}
        >
          <ChevronRight />
        </Button>
      </div>

      <div className="absolute right-1 bottom-1/2 z-(--z-dialog) flex translate-y-1/2 flex-row gap-1">
        <Button
          size="icon"
          className="size-6"
          hint={t("common.delete")}
          onClick={() => remove()}
          disabled={!selected || isPlaceholderSelected}
        >
          <Trash />
        </Button>
      </div>

      <div className="absolute top-1 right-1 z-(--z-dialog) flex flex-row gap-1">
        <Button
          size="icon"
          className="size-6"
          hint={t("search.dither.edit")}
          onClick={() => openPreview()}
          disabled={!selected || isPlaceholderSelected || previewBusy}
        >
          <Pencil />
        </Button>
      </div>
    </section>
  );
}

export default ImagePicker;
