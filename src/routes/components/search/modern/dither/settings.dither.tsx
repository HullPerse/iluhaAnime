import { Plus } from "lucide-react";
import { useCallback, useMemo } from "react";
import { systemApi } from "@/api/system.api";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { DITHER_PER_PAGE, DITHER_PLACEHOLDER_ID } from "@/config/graphics/dither.config";
import { useI18n } from "@/hooks/i18n.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { useDitherPageImages } from "@/hooks/search/dither/page.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { toUserImage } from "@/lib/graphics/image.utils";
import { showError } from "@/lib/core/ui/notification.utils";
import { paginate } from "@/lib/core/text/pagination.utils";
import DitherPreviewModal from "@/routes/components/search/modern/dither/preview/modal.preview";
import { patchSettings } from "@/store/settings.store";
import type { WallpaperDispFilters } from "@/types/ui/settings";
import type { UserImage } from "@/types/core/userimage";
import { useDitherSettings } from "@/hooks/search/dither/settings.hook";
import ImagePicker from "@/routes/components/search/modern/dither/settings/images.settings";
import DisplayOptions from "@/routes/components/search/modern/dither/settings/display.settings";

async function openDitherPreview({
  selected,
  isPlaceholderSelected,
  rows,
  setRows,
  setPreviewImage,
  setPreview,
  setPreviewBusy,
  t,
}: {
  selected: string | null;
  isPlaceholderSelected: boolean;
  rows: Record<string, UserImage>;
  setRows: React.Dispatch<React.SetStateAction<Record<string, UserImage>>>;
  setPreviewImage: React.Dispatch<React.SetStateAction<UserImage | null>>;
  setPreview: React.Dispatch<React.SetStateAction<boolean>>;
  setPreviewBusy: React.Dispatch<React.SetStateAction<boolean>>;
  t: ReturnType<typeof useI18n>["t"];
}) {
  if (!selected || isPlaceholderSelected) return;
  const cached = rows[selected];

  if (cached) {
    setPreviewImage(cached);
    setPreview(true);

    return;
  }

  setPreviewBusy(true);
  await (async () => {
    const [image, error] = await attempt(systemApi.getDitherImage(selected));

    if (error) {
      showError(t("common.error"), t("search.dither.load.error"));

      return;
    }

    const mapped = toUserImage(image);
    setRows((prev) => ({ ...prev, [mapped.id]: mapped }));
    setPreviewImage(mapped);
    setPreview(true);
  })().finally(() => {
    setPreviewBusy(false);
  });
}

function DitherSettings({ onClose }: { onClose: () => void }) {
  const {
    t,
    page,
    setPage,
    preview,
    setPreview,
    selected,
    setSelected,
    queryClient,
    displayFilters,
    searchShadow,
    wallpaperShadow,
    scanlines,
    metas,
    rows,
    setRows,
    loading,
    pageLoading,
    setPageLoading,
    previewImage,
    setPreviewImage,
    previewBusy,
    setPreviewBusy,
    uploadName,
    uploading,
    placeholder,
    isPlaceholderSelected,
    upload,
    remove,
  } = useDitherSettings();

  const openPreview = () =>
    openDitherPreview({
      selected,
      isPlaceholderSelected,
      rows,
      setRows,
      setPreviewImage,
      setPreview,
      setPreviewBusy,
      t,
    });

  const patchDisplayFilters = (partial: Partial<WallpaperDispFilters>) => {
    patchSettings({ wallpaperFilters: { ...displayFilters, ...partial } });
  };

  const save = () => {
    patchSettings({ selectedDitherId: isPlaceholderSelected ? null : selected });
    queryClient.invalidateQueries({ queryKey: queryKeys.wallpaperScope() });
    onClose();
  };

  const entryIds = useMemo<string[]>(
    () => [DITHER_PLACEHOLDER_ID, ...metas.map((meta) => meta.id)],
    [metas],
  );
  const { lastPage } = usePagination(entryIds.length, DITHER_PER_PAGE, page, setPage);
  const pagedIds = useMemo<string[]>(
    () => paginate(entryIds, page, DITHER_PER_PAGE),
    [entryIds, page],
  );
  const visibleImages = useMemo<UserImage[]>(
    () =>
      pagedIds
        .map((id) => (id === DITHER_PLACEHOLDER_ID ? placeholder : rows[id]))
        .filter((image): image is UserImage => image !== undefined),
    [pagedIds, placeholder, rows],
  );

  useDitherPageImages({ pagedIds, rows, setRows, setPageLoading, t });

  const handleSetPreview = () => setPreview(false);
  const handleSaved = useCallback<(updated: UserImage) => void>(
    (updated) => {
      setRows((prev) => ({ ...prev, [updated.id]: updated }));
      setPreviewImage(updated);
      queryClient.invalidateQueries({ queryKey: queryKeys.wallpaperScope() });
    },
    [setRows, setPreviewImage, queryClient],
  );

  if (preview && previewImage) {
    return (
      <DitherPreviewModal image={previewImage} onBack={handleSetPreview} onSaved={handleSaved} />
    );
  }

  return (
    <Modal
      header={t("search.dither.title")}
      onClose={onClose}
      headerActions={
        <Button
          variant="bare"
          size="none"
          hint={t("search.dither.add")}
          onClick={() => upload()}
          disabled={uploading}
          className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px disabled:cursor-default disabled:brightness-90"
        >
          <Plus className="size-2.5" />
        </Button>
      }
      className="w-xl"
    >
      <ImagePicker
        loading={loading}
        pageLoading={pageLoading}
        t={t}
        visibleImages={visibleImages}
        setSelected={setSelected}
        selected={selected}
        uploading={uploading}
        uploadName={uploadName}
        setPage={setPage}
        page={page}
        lastPage={lastPage}
        remove={remove}
        isPlaceholderSelected={isPlaceholderSelected}
        openPreview={openPreview}
        previewBusy={previewBusy}
      />
      <DisplayOptions
        t={t}
        displayFilters={displayFilters}
        patchDisplayFilters={patchDisplayFilters}
        scanlines={scanlines}
        searchShadow={searchShadow}
        wallpaperShadow={wallpaperShadow}
        save={save}
      />
    </Modal>
  );
}

export default DitherSettings;
