import { useQueryClient } from "@tanstack/react-query";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useState } from "react";
import { systemApi } from "@/api/system.api";
import { DITHER_PLACEHOLDER_ID, DITHER_PLACEHOLDER_SRC } from "@/config/graphics/dither.config";
import { useI18n } from "@/hooks/i18n.hook";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { toUserImage } from "@/lib/graphics/image.utils";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { DitherImageMeta, UserImage } from "@/types/core/userimage";

export function useDitherSettings() {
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
