import { useCell } from "@hullperse/hp_utils/react";
import { ReaderLoupe } from "@/routes/components/manga/reader/loupe.reader";
import { ReaderImageMenu } from "@/routes/components/manga/reader/image.menu.reader";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import { fetchMangaPage } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { readerPageFrames } from "@/config/manga/reader.config";
import { useI18n } from "@/hooks/i18n.hook";
import { pageKey } from "@/lib/manga/reader.query.utils";
import { ReaderLoading } from "@/routes/components/manga/reader/loading.reader";
import { settingsAtoms } from "@/store/settings.store";

const stripPageFrames = {
  none: { sides: "", top: "", bottom: "" },
  dark: {
    sides: "border-x-2 border-black",
    top: "border-t-2 border-black",
    bottom: "border-b-2 border-black",
  },
  light: {
    sides: "border-x-2 border-white",
    top: "border-t-2 border-white",
    bottom: "border-b-2 border-white",
  },
  shadow: {
    sides: "border-x border-black/50 shadow-[-8px_0_24px_#0009,8px_0_24px_#0009]",
    top: "border-t border-black/50",
    bottom: "border-b border-black/50",
  },
  win95: {
    sides:
      "border-x-2 border-l-win-highlight border-r-win-shadow shadow-[1px_0_0_#000,-1px_0_0_#000]",
    top: "border-t-2 border-t-win-highlight",
    bottom: "border-b-2 border-b-win-shadow",
  },
  gold: {
    sides: "border-x-2 border-[var(--color-fav-gold,#facc15)] shadow-[1px_0_0_#000,-1px_0_0_#000]",
    top: "border-t-2 border-[var(--color-fav-gold,#facc15)]",
    bottom: "border-b-2 border-[var(--color-fav-gold,#facc15)]",
  },
  inset: {
    sides: "border-x border-white/40 shadow-[inset_1px_0_0_#ffffff66,inset_-1px_0_0_#ffffff66]",
    top: "border-t border-white/40",
    bottom: "border-b border-white/40",
  },
};

function stripFrameClass(frame: keyof typeof stripPageFrames, first: boolean, last: boolean) {
  const design = stripPageFrames[frame];

  return [design.sides, first && design.top, last && design.bottom].filter(Boolean).join(" ");
}

export function ReaderPage({
  manifest,
  page,
  strip,
  first,
  last,
  half,
  inspect,
  onLoad,
}: {
  manifest: string;
  page: number;
  strip: boolean;
  first?: boolean;
  last?: boolean;
  half?: "left" | "right";
  inspect?: (page: number, wide: boolean) => void;
  onLoad: (page: number) => void;
}) {
  const { t } = useI18n();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number | null } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>();
  const brightness = useCell(settingsAtoms.mangaBrightness);
  const frame = useCell(settingsAtoms.mangaReaderFrame);
  const radius = useCell(settingsAtoms.mangaReaderPageRadius);
  const containerWidth = useCell(settingsAtoms.mangaReaderWidth);
  const zoom = useCell(settingsAtoms.mangaReaderZoom);
  const stripWidth = Math.min(100, (containerWidth * zoom) / 100);
  const loadPage = useCallback<() => Promise<Blob>>(
    () => fetchMangaPage(manifest, page, setProgress),
    [manifest, page],
  );
  const { data, error, refetch } = useQuery({
    queryKey: pageKey(manifest, page),
    queryFn: loadPage,
    staleTime: 120_000,
    gcTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (!data) return;
    const next = URL.createObjectURL(data);
    setUrl(next);

    return () => URL.revokeObjectURL(next);
  }, [data]);

  const handleClick = useCallback<() => Promise<void>>(async () => {
    await refetch();
  }, [refetch]);

  if (error) {
    return (
      <div role="alert" className="flex min-h-40 items-center justify-center gap-2">
        {t("manga.reader.pageFailed")}
        <Button onClick={handleClick}>{t("manga.search.retry")}</Button>
      </div>
    );
  }

  if (!url || !data) {
    return <ReaderLoading label={t("manga.reader.pageLoading")} progress={progress} />;
  }

  const split = size && half && size.width > size.height;
  const frameClass = strip
    ? stripFrameClass(frame, first === true, last === true)
    : readerPageFrames[frame];

  return (
    <ReaderImageMenu data={data}>
      <span
        data-reader-page-shape
        style={{
          borderRadius: radius,
          ...(split
            ? {
                overflow: "hidden",
                width: `min(100%, ${size.width / 2}px, ${(size.width / size.height) * 50}dvh)`,
              }
            : strip
              ? { width: `${stripWidth}%`, maxWidth: `${(52 * zoom) / 100}rem` }
              : undefined),
        }}
        className={strip ? "relative mx-auto grid" : "relative block w-full max-w-full"}
      >
        <img
          ref={setImage}
          data-manga-image={page}
          data-reader-page-shape
          src={url}
          alt={t("manga.search.page", { page: page + 1 })}
          className="block h-auto w-full"
          onLoad={(event) => {
            const image = event.currentTarget;

            if (!strip) {
              setSize({ width: image.naturalWidth, height: image.naturalHeight });
              inspect?.(page, image.naturalWidth > image.naturalHeight);
            }

            onLoad(page);
          }}
          style={{
            filter: `brightness(${brightness}%)`,
            borderRadius: split ? undefined : radius,
            ...(split && {
              width: "200%",
              maxWidth: "none",
              transform: half === "right" ? "translateX(-50%)" : undefined,
            }),
          }}
        />
        <ReaderLoupe image={image} />
        {frameClass && (
          <span
            aria-hidden
            data-manga-page-frame={frame}
            data-reader-page-shape
            className={`pointer-events-none absolute inset-0 rounded-[inherit] ${frameClass}`}
          />
        )}
      </span>
    </ReaderImageMenu>
  );
}
