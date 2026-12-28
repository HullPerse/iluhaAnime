import { cn } from "cn";
import {
  ImgHTMLAttributes,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { isAniListPlaceholder } from "@/lib/anilist/image.utils";
import { createLruCache } from "@hullperse/hp_utils/lruCache";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import type { ScheduledTask } from "@/types/core/shared";

const RETRY_DELAYS = [500, 1500];
const loadedSources = createLruCache<string, true>(300);

const Image = ({
  src,
  alt,
  className,
  width,
  height,
  type = "cover",
  ...props
}: {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  type?: "cover" | "contain";
} & ImgHTMLAttributes<HTMLImageElement>) => {
  const { t } = useI18n();
  const [isLoaded, setIsLoaded] = useState<boolean>(() => loadedSources.has(src));
  const [finalSrc, setFinalSrc] = useState<string>(src);
  const [retryKey, setRetryKey] = useState<number>(0);
  const attemptRef = useRef<number>(0);
  const srcRef = useRef<string>(src);
  const timerRef = useRef<ScheduledTask | null>(null);

  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    srcRef.current = src;
    setFinalSrc(src);
    setIsLoaded(loadedSources.has(src));
    attemptRef.current = 0;

    return () => {
      timerRef.current?.cancel();
      timerRef.current = null;
    };
  }, [src]);

  useLayoutEffect(() => {
    const image = imgRef.current;

    if (finalSrc !== "" && image?.complete && image.naturalWidth > 0) {
      loadedSources.set(finalSrc, true);
      setIsLoaded(true);
    }
  }, [finalSrc]);

  const handleLoad = useCallback<() => void>(() => {
    loadedSources.set(srcRef.current, true);
    setIsLoaded(true);
  }, []);

  const handleError = useCallback<(e: React.SyntheticEvent<HTMLImageElement>) => void>(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      if (e.currentTarget.getAttribute("src") !== srcRef.current) return;
      const attempt = attemptRef.current + 1;
      attemptRef.current = attempt;

      if (attempt <= RETRY_DELAYS.length) {
        const delay = RETRY_DELAYS[attempt - 1] ?? 1000;
        timerRef.current?.cancel();
        timerRef.current = scheduleTask("timeout", delay, () => setRetryKey((key) => key + 1));
      } else {
        setFinalSrc("");
      }
    },
    [],
  );

  return (
    <div
      className={cn("relative flex w-full items-center overflow-hidden", className)}
      aria-busy={!isAniListPlaceholder(src) && !isLoaded && Boolean(finalSrc)}
      style={{
        aspectRatio: width && height ? `${width}/${height}` : undefined,
      }}
    >
      {finalSrc && !isAniListPlaceholder(src) ? (
        <>
          {!isLoaded && (
            <div
              className="bg-surface absolute inset-0 animate-pulse motion-reduce:animate-none"
              aria-hidden
            />
          )}
          <img
            key={retryKey}
            ref={imgRef}
            src={finalSrc}
            alt={alt}
            width={width}
            height={height}
            referrerPolicy="no-referrer"
            className={cn(
              "absolute inset-0 h-full w-full transition-opacity duration-200",
              type === "cover" ? "object-cover" : "object-contain",
              isLoaded ? "opacity-100" : "opacity-0",
            )}
            loading="lazy"
            decoding="async"
            onLoad={handleLoad}
            onError={handleError}
            {...props}
          />
        </>
      ) : (
        <div className="image-fallback" role="img" aria-label={alt || t("image.unavailable")}>
          <span className="image-fallback-emboss" aria-hidden />
          <span className="image-fallback-caption text-xs" aria-hidden>
            {t("image.unavailable")}
          </span>
        </div>
      )}
    </div>
  );
};

export default memo(Image);
