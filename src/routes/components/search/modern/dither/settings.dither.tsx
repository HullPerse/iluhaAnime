import { useQueryClient } from "@tanstack/react-query";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { cn } from "cn";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { systemApi } from "@/api/system.api";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import Slider from "@/components/ui/range.component";
import {
  WALLPAPER_DISPLAY_PRESETS,
  WALLPAPER_DISPLAY_SLIDERS,
} from "@/config/graphics/wallpaper.config";
import {
  DITHER_PER_PAGE,
  DITHER_PLACEHOLDER_ID,
  DITHER_PLACEHOLDER_SRC,
} from "@/config/graphics/dither.config";
import { useI18n } from "@/hooks/i18n.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { toUserImage } from "@/lib/graphics/image.utils";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { paginate } from "@/lib/core/text/pagination.utils";
import { DitherUploadSlot } from "@/routes/components/search/modern/dither/placeholder.dither";
import DitherPreviewModal from "@/routes/components/search/modern/dither/preview/modal.preview";
import { ShadowControls } from "@/routes/components/search/modern/dither/shadow.dither";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { WallpaperDispFilters } from "@/types/ui/settings";
import type { DitherImageMeta, UserImage } from "@/types/core/userimage";

const handlePatchSettings: (checked: boolean) => void = (checked) =>
  patchSettings({ wallpaperScanlines: checked });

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
  } = useLogicPart1();

  const openPreview = async () => {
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
  };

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

  useEffect(() => {
    const missing = pagedIds.filter((id) => id !== DITHER_PLACEHOLDER_ID && rows[id] === undefined);

    if (missing.length === 0) return;
    let cancelled = false;
    setPageLoading(true);
    attempt(systemApi.getDitherImages(missing))
      .then(([data, error]) => {
        if (cancelled) return;

        if (error) showError(t("common.error"), t("search.dither.load.error"));
        else {
          setRows((prev) => {
            const next = { ...prev };

            for (const image of data.map(toUserImage)) next[image.id] = image;

            return next;
          });
        }
        setPageLoading(false);

        return null;
      })
      .catch((error: unknown) =>
        reportBackgroundError("srcroutescomponentssearchmoderndithersettings.dither", error),
      );

    return () => {
      cancelled = true;
    };
  }, [pagedIds, rows, t, setPageLoading, setRows]);

  const handleSetPreview = useCallback<() => void>(() => setPreview(false), [setPreview]);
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
      <renderParts.part1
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
      <renderParts.part2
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

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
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
  visibleImages: import("@/types/core/userimage").UserImage[];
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

function renderPart2({
  t,
  displayFilters,
  patchDisplayFilters,
  scanlines,
  searchShadow,
  wallpaperShadow,
  save,
}: {
  t: ReturnType<typeof useI18n>["t"];
  displayFilters: import("@/types/ui/settings").WallpaperDispFilters;
  patchDisplayFilters: (
    partial: Partial<import("@/types/ui/settings").WallpaperDispFilters>,
  ) => void;
  scanlines: boolean;
  searchShadow: import("@/types/ui/settings").WallpaperShadow;
  wallpaperShadow: import("@/types/ui/settings").WallpaperShadow;
  save: () => void;
}) {
  return (
    <>
      <section className="flex w-full flex-col gap-1">
        <h3 className="windows95-text text-xs font-bold">{t("search.dither.display.title")}</h3>
        <div className="flex flex-row gap-1">
          {WALLPAPER_DISPLAY_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              className="h-5 flex-1 px-1 text-xs"
              title={t(preset.label)}
              onClick={() => patchSettings({ wallpaperFilters: { ...preset.filters } })}
            >
              {t(preset.label)}
            </Button>
          ))}
        </div>
        {WALLPAPER_DISPLAY_SLIDERS.map((row) => (
          <Slider
            key={row.key}
            label={t(row.label)}
            min={row.min}
            max={row.max}
            step={row.step}
            value={displayFilters[row.key]}
            onChange={(value) => patchDisplayFilters({ [row.key]: value })}
          />
        ))}
        <div className="flex flex-row gap-2">
          <label className="flex cursor-pointer flex-row items-center gap-1">
            <Checkbox checked={scanlines} onChange={handlePatchSettings} />
            <span className="windows95-text text-xs">{t("search.dither.display.scanlines")}</span>
          </label>
        </div>
        <ShadowControls
          heading={t("search.dither.display.shadow.title")}
          value={searchShadow}
          showLength={false}
          onPatch={(partial) => patchSettings({ searchShadow: { ...searchShadow, ...partial } })}
        />
        <ShadowControls
          heading={t("search.dither.display.shadow.wallpaper")}
          value={wallpaperShadow}
          onPatch={(partial) =>
            patchSettings({ wallpaperShadow: { ...wallpaperShadow, ...partial } })
          }
        />
      </section>

      <section className="mt-auto flex w-full flex-row gap-2">
        <Button className="flex-1" variant="success" onClick={() => save()}>
          {t("search.dither.save")}
        </Button>
      </section>
    </>
  );
}

function useLogicPart1() {
  const { t } = useI18n();
  const storedSelection = useCell(settingsAtoms.selectedDitherId);
  const [page, setPage] = useState<number>(1);
  const [preview, setPreview] = useState<boolean>(false);
  const [selected, setSelected] = useState<string | null>(storedSelection ?? DITHER_PLACEHOLDER_ID);
  const queryClient = useQueryClient();
  const displayFilters = useCell(settingsAtoms.wallpaperFilters);
  const searchShadow = useCell(settingsAtoms.searchShadow);
  const wallpaperShadow = useCell(settingsAtoms.wallpaperShadow);
  const scanlines = useCell(settingsAtoms.wallpaperScanlines);
  const [metas, setMetas] = useState<DitherImageMeta[]>([]);
  const [rows, setRows] = useState<Record<string, UserImage>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [pageLoading, setPageLoading] = useState<boolean>(false);
  const [previewImage, setPreviewImage] = useState<UserImage | null>(null);
  const [previewBusy, setPreviewBusy] = useState<boolean>(false);
  const [uploadName, setUploadName] = useState<string | null>(null);
  const uploading = uploadName !== null;
  const placeholder = useMemo<UserImage>(
    () => ({
      id: DITHER_PLACEHOLDER_ID,
      name: t("search.dither.placeholder"),
      mimeType: "image/jpeg",
      url: DITHER_PLACEHOLDER_SRC,
      originalUrl: null,
      version: null,
      createdAt: 0,
    }),
    [t],
  );
  const isPlaceholderSelected = selected === DITHER_PLACEHOLDER_ID;

  const refresh = useCallback<() => Promise<void>>(async () => {
    setLoading(true);
    await (async () => {
      const [data, error] = await attempt(systemApi.listDitherImageMeta());

      if (error) showError(t("common.error"), t("search.dither.load.error"));
      else setMetas(data);
    })().finally(() => {
      setLoading(false);
    });
  }, [t]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const upload = async () => {
    const picked = await openDialog({
      directory: false,
      filters: [{ extensions: ["png", "jpg", "jpeg", "webp"], name: "Image" }],
      multiple: false,
      title: t("search.dither.upload.image"),
    });

    if (!picked || Array.isArray(picked)) return;

    if (picked.toLowerCase().endsWith(".gif")) {
      showError(t("common.error"), t("search.dither.upload.gif"));

      return;
    }

    setUploadName(fileNameFromPath(picked));
    const [image, error] = await attempt(systemApi.importDitherImage(picked));

    if (error) showError(t("common.error"), error.message ?? t("search.dither.upload.error"));
    else {
      setMetas((items) => [
        {
          id: image.id,
          name: image.name,
          mimeType: image.mimeType,
          hasOriginal: image.originalPath !== null,
          createdAt: image.createdAt,
        },
        ...items.filter((item) => item.id !== image.id),
      ]);
      const mapped = toUserImage(image);
      setRows((prev) => ({ ...prev, [mapped.id]: mapped }));
      setSelected(mapped.id);
      setPage(1);
    }

    setUploadName(null);
  };

  const remove = async () => {
    if (!selected || isPlaceholderSelected) return;
    const [, error] = await attempt(systemApi.deleteDitherImage(selected));

    if (error) return showError(t("common.error"), formatErrorDetail(error));
    const removedId = selected;
    setMetas((items) => items.filter((item) => item.id !== removedId));
    setRows((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== removedId)));
    setSelected(DITHER_PLACEHOLDER_ID);

    if (storedSelection === selected) patchSettings({ selectedDitherId: null });
  };

  return {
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
  };
}
