import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { anilistApi } from "@/api/anilist.api";
import { parseScoreFormat } from "@/lib/anilist/anilist.score.utils";
import { resolveSaveStatus } from "@/lib/anilist/progress.stepper.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { formatErrorDetail, showError } from "@/lib/core/ui/notification.utils";
import { useI18n } from "@/hooks/i18n.hook";
import { markOwnStatus } from "@/store/anilist.store";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { anilistProgOverride } from "@/store/anilist.progress.store";
import type { QueryClient } from "@tanstack/react-query";
import type {
  AniListCollection,
  AniListEntry,
  AniMangaOverview,
  AnilistRouteData,
} from "@/types/anilist/anilist";
import type { MenuChange, MenuEntryChange, MenuMedia } from "@/types/anilist/media.menu";

export const mediaMenuMutationKey = (id: number): readonly ["anilist-media-menu", number] => [
  "anilist-media-menu",
  id,
];

function ownMedia(client: QueryClient, media: MenuMedia, manga: boolean, active = true) {
  const baseKey = queryKeys.anilistData();
  const base = client.getQueryData<AnilistRouteData>(baseKey);
  const user = base?.user;
  const lists = manga
    ? client.getQueryData<AniListCollection[]>([...baseKey, "MANGA", "lists", user?.id])
    : base?.lists;
  const favourites = manga
    ? client.getQueryData<AniMangaOverview>([...baseKey, "MANGA", "overview", user?.id])?.favourites
    : base?.favourites;
  const entry = active
    ? lists?.flatMap((list) => list.entries).find((row) => row.media.id === media.id)
    : undefined;

  return { user, lists, favourites, entry };
}

function mediaTotal(media: MenuMedia, entry: AniListEntry | undefined, manga: boolean) {
  return (
    (manga
      ? (media.chapters ?? entry?.media.chapters)
      : (media.episodes ?? entry?.media.episodes)) ?? null
  );
}

async function saveChange(
  media: MenuMedia,
  manga: boolean,
  current: AniListEntry | undefined,
  patch: MenuEntryChange,
) {
  const total = mediaTotal(media, current, manga);
  const previousStatus = current?.list_status ?? "PLANNING";
  const status =
    patch.status ??
    (patch.progress === undefined || patch.progress === null
      ? previousStatus
      : resolveSaveStatus(patch.progress, total, previousStatus));
  const saved = await anilistApi.saveEntry({
    mediaId: media.id,
    mediaType: manga ? "MANGA" : "ANIME",
    progress: current?.progress ?? null,
    progressVolumes: current?.progress_volumes,
    score: current?.score ?? null,
    notes: current?.notes ?? null,
    customLists: current?.custom_lists ?? [],
    ...patch,
    status,
  });
  markOwnStatus(media.id, saved.status ?? status);
}

export function useMediaMenu(media: MenuMedia, open: boolean) {
  const client = useQueryClient();
  const { t } = useI18n();
  const manga =
    media.media_type === "MANGA" || (media.media_type == null && anilistMangaMode.get());
  const mediaType = manga ? "MANGA" : "ANIME";
  const { user, lists, favourites, entry } = ownMedia(client, media, manga, open);
  const mutationKey = mediaMenuMutationKey(media.id);
  const custom = useQuery({
    queryKey: [...queryKeys.customLists(), mediaType],
    queryFn: () => anilistApi.getCustomLists(mediaType),
    enabled: open && Boolean(user && entry),
    retry: false,
    subscribed: open,
  });
  const change = useMutation({
    mutationKey,
    scope: { id: `anilist-media-menu:${media.id}` },
    mutationFn: async (action: MenuChange) => {
      const current = ownMedia(client, media, manga);

      if (!user || current.user?.id !== user.id || !current.lists) {
        throw new Error(t("anilist.menu.unavailable"));
      }

      if (action.kind === "favourite") {
        if (manga) await anilistApi.toggleMangaFavourite(media.id);
        else await anilistApi.toggleFavourite(media.id);

        return;
      }

      if (anilistProgOverride.get(media.id)) throw new Error(t("anilist.menu.unavailable"));

      if (action.kind === "delete") {
        if (!(await anilistApi.deleteEntry(media.id, user.id))) {
          throw new Error(t("anilist.controls.delete.error"));
        }

        return;
      }

      await saveChange(media, manga, current.entry, action.patch);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.anilistData() }),
        client.invalidateQueries({ queryKey: ["anilist", "manga"] }),
        client.invalidateQueries({ queryKey: queryKeys.cardsShellScope() }),
        client.invalidateQueries({ queryKey: queryKeys.cardsPacksScope() }),
      ]);
    },
    onError: (error) => showError(t("common.error"), formatErrorDetail(error)),
  });
  const disabled =
    !user ||
    !lists ||
    change.isPending ||
    client.isMutating({ mutationKey }) > 0 ||
    Boolean(anilistProgOverride.get(media.id));

  return {
    manga,
    entry,
    format: parseScoreFormat(user?.score_format),
    total: mediaTotal(media, entry, manga),
    disabled,
    loggedIn: Boolean(user),
    favourite: favourites?.some((row) => row.id === media.id) ?? false,
    favouriteKnown: Boolean(favourites),
    customLists: custom.data ?? [],
    change: change.mutate,
  };
}
