import type { NovelImageActions } from "@/types/manga/novel";
import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { fetchNovelImage } from "@/api/manga.api";
import { cn } from "cn";
import { readerPageFrames } from "@/config/manga/reader.config";
import { ipcErrorCode } from "@/lib/core/system/ipc.error.utils";
import { Button } from "@/components/ui/button.component";
import { ReaderLoupe } from "@/routes/components/manga/reader/loupe.reader";
import { ReaderImageMenu } from "@/routes/components/manga/reader/image.menu.reader";
import { useI18n } from "@/hooks/i18n.hook";
import { settingsAtoms } from "@/store/settings.store";
import { novelPageStyle } from "@/lib/manga/novel.appearance.utils";

export function NovelImage({
  manifest,
  index,
  sourceUrl,
  alt,
  actions,
}: {
  manifest: string;
  index: number;
  sourceUrl?: string | undefined;
  alt?: string | undefined;
  actions?: NovelImageActions | undefined;
}) {
  const {
    t,
    frame,
    pageRadius,
    imageBrightness,
    backgroundColor,
    color,
    anchor,
    image,
    setImage,
    imageElement,
    setImageElement,
    error,
    setError,
    refreshing,
    retryImage,
  } = useLogicPart1({ manifest, index, actions });

  return (
    <span
      ref={anchor}
      data-novel-illustration-page={index}
      className={cn(
        "mx-auto grid w-full max-w-[52rem] place-items-center",
        !image && "min-h-[calc(100dvh-8rem)]",
      )}
    >
      {image ? (
        <ReaderImageMenu data={image.data}>
          <img
            ref={setImageElement}
            data-reader-page-shape
            src={image.url}
            alt={alt || t("manga.novel.image")}
            style={{ borderRadius: pageRadius, filter: `brightness(${imageBrightness}%)` }}
            className={cn(
              "mx-auto h-auto max-h-[calc(100dvh-9.5rem)] w-auto max-w-full object-contain",
              readerPageFrames[frame],
            )}
            onError={() => {
              setImage(undefined);
              setError("Parse");
            }}
          />
          <ReaderLoupe image={imageElement} />
        </ReaderImageMenu>
      ) : (
        error && (
          <span
            data-novel-illustration-error
            data-reader-page-shape
            style={{ backgroundColor, color, borderRadius: pageRadius }}
            className={cn(
              "grid w-full place-content-center gap-3 self-stretch overflow-hidden border border-dashed border-current/30 px-4 py-6 text-center font-sans",
              readerPageFrames[frame],
            )}
          >
            <span role="status" className="grid gap-1">
              <strong className="text-sm">{t("manga.novel.imageError")}</strong>
              {error === "Blocked" && (
                <span className="text-xs opacity-75">{t("manga.novel.imageBlocked")}</span>
              )}
              {error === "ImageLimitExceeded" && (
                <span className="text-xs opacity-75">{t("manga.novel.imageLimit")}</span>
              )}
            </span>
            <span className="flex flex-wrap justify-center gap-2 text-xs">
              <Button
                variant="ghost"
                className="border border-current/30 text-inherit hover:bg-current/10 focus-visible:outline-current"
                disabled={refreshing}
                onClick={retryImage}
              >
                {t("manga.search.retry")}
              </Button>
              {sourceUrl ? (
                <Button
                  variant="ghost"
                  className="text-inherit underline hover:bg-current/10 focus-visible:outline-current"
                  onClick={() =>
                    openUrl(sourceUrl).catch((failure: unknown) =>
                      reportBackgroundError("manga.novel-illustration", failure),
                    )
                  }
                >
                  {t("manga.novel.openSourceImage")}
                </Button>
              ) : (
                actions && (
                  <Button
                    variant="ghost"
                    className="text-inherit underline hover:bg-current/10 focus-visible:outline-current"
                    onClick={() => actions.openSource()}
                  >
                    {t("manga.novel.openSourceChapter")}
                  </Button>
                )
              )}
            </span>
          </span>
        )
      )}
    </span>
  );
}

function useLogicPart1({
  manifest,
  index,
  actions,
}: {
  manifest: string;
  index: number;
  actions: import("@/types/manga/novel").NovelImageActions | undefined;
}) {
  const { t } = useI18n();
  const appearance = useCell(settingsAtoms.novelReader);
  const { frame = "none", pageRadius = 0, imageBrightness = 100 } = appearance;
  const { backgroundColor, color } = novelPageStyle(appearance);
  const anchor = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<{ url: string; data: Blob }>();
  const [imageElement, setImageElement] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState<number>(0);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  useEffect(() => {
    const element = anchor.current;

    if (!element) return;
    let active = true;
    let objectUrl: string | undefined;
    const load = () => {
      fetchNovelImage(manifest, index)
        .then((blob) => {
          if (!active) return;
          objectUrl = URL.createObjectURL(blob);
          setImage({ url: objectUrl, data: blob });

          return undefined;
        })
        .catch((failure: unknown) => {
          if (active) setError(ipcErrorCode(failure) ?? "Network");
        });
    };

    const observer =
      attempt > 0
        ? null
        : new IntersectionObserver(
            ([entry]) => {
              if (!entry?.isIntersecting) return;
              observer?.disconnect();
              load();
            },
            { rootMargin: "400px" },
          );

    if (observer) observer.observe(element);
    else load();

    return () => {
      active = false;
      observer?.disconnect();

      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, index, manifest]);

  function retry() {
    setError(undefined);
    setAttempt((value) => value + 1);
  }

  async function retryImage() {
    if (error !== "ExpiredPages" || !actions) {
      retry();

      return;
    }

    setRefreshing(true);
    await actions
      .refreshManifest()
      .then(retry)
      .catch((failure: unknown) => {
        setError(ipcErrorCode(failure) ?? "Network");
      })
      .finally(() => setRefreshing(false));
  }

  return {
    t,
    frame,
    pageRadius,
    imageBrightness,
    backgroundColor,
    color,
    anchor,
    image,
    setImage,
    imageElement,
    setImageElement,
    error,
    setError,
    refreshing,
    retryImage,
  };
}
