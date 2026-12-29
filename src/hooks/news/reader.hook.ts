import { openUrl } from "@tauri-apps/plugin-opener";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { useCallback, useMemo, useState } from "react";
import { newsApi } from "@/api/news.api";
import { useClipboard } from "@/hooks/clipboard.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useImageMenuEntries } from "@/hooks/image.menu.hook";
import { useAnilistSignedIn } from "@/hooks/anilist/session.hook";
import { buildNewsLink } from "@/lib/core/system/deeplink.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { showError } from "@/lib/core/ui/notification.utils";
import { settingsAtoms } from "@/store/settings.store";
import { LOCAL_TIME_ZONE } from "@/lib/core/text/time.utils";
import type { NewsAttachment, NewsItem, NewsReaderMode } from "@/types/news/news";

const imageUrl = (attachment: NewsAttachment): string =>
  attachment.fullUrl ?? attachment.previewUrl;

export function useNewsReader({ item, page }: { item: NewsItem; page: number }) {
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<NewsReaderMode>({ kind: "post" });
  const { copied: linkCopied, copy } = useClipboard(1500);
  const handleCopyLink = useCallback<() => void>(() => {
    ignore(
      copy(buildNewsLink(item.id, page)).then((error) => {
        if (error !== null) reportBackgroundError("news.copy-link", error);
      }),
    );
  }, [copy, item.id, page]);

  const stamp = useMemo<string>(
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "long",
        timeStyle: "short",
        timeZone: LOCAL_TIME_ZONE,
      }).format(new Date(item.createdAt)),
    [item.createdAt, locale],
  );
  const images = useMemo<NewsAttachment[]>(
    () => item.attachments.filter((attachment) => attachment.kind === "image"),
    [item.attachments],
  );
  const imageUrls = useMemo<string[]>(() => images.map(imageUrl), [images]);
  const viewerImage = mode.kind === "image" ? (mode.images.at(mode.index) ?? null) : null;
  const imageMenuEntries = useImageMenuEntries(viewerImage, true);
  const handleOpenExternal = useCallback<(url: string) => void>((url: string): void => {
    ignore(
      attempt(openUrl(url)).then(([, error]) => {
        if (error !== null) reportBackgroundError("news.open-external", error);

        return null;
      }),
    );
  }, []);
  const newsProxyUrl = useCell(settingsAtoms.newsProxyUrl) ?? "";
  const anilistProxyUrl = useCell(settingsAtoms.anilistProxyUrl) ?? "";
  const signedIn = useAnilistSignedIn();
  const [animeLinkPending, setAnimeLinkPending] = useState<boolean>(false);
  const [animeDetailId, setAnimeDetailId] = useState<number | null>(null);
  const linkedAnimeId = item.linkedAnimeId ?? null;
  const handleOpenAniList = useCallback<() => void>((): void => {
    if (linkedAnimeId === null || animeLinkPending) return;
    setAnimeLinkPending(true);
    ignore(
      attempt(newsApi.animeLink(linkedAnimeId, newsProxyUrl || null, anilistProxyUrl || null)).then(
        ([link, error]) => {
          setAnimeLinkPending(false);

          if (error !== null) {
            reportBackgroundError("news.anilist-link", error);
            showError(t("common.error"), t("news.anilist.error"));

            return null;
          }

          if (link === null) {
            showError(t("common.error"), t("news.anilist.missing"));

            return null;
          }

          setAnimeDetailId(link.anilistId);

          return null;
        },
      ),
    );
  }, [anilistProxyUrl, animeLinkPending, linkedAnimeId, newsProxyUrl, t]);
  const back = () => setMode({ kind: "post" });

  const handleBack = useCallback<() => void>(() => setAnimeDetailId(null), [setAnimeDetailId]);

  return {
    t,
    mode,
    setMode,
    linkCopied,
    handleCopyLink,
    stamp,
    images,
    imageUrls,
    imageMenuEntries,
    handleOpenExternal,
    signedIn,
    animeLinkPending,
    animeDetailId,
    linkedAnimeId,
    handleOpenAniList,
    back,
    handleBack,
  };
}
