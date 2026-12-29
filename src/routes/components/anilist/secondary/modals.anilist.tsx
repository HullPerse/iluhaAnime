import { collectWatchedIds } from "@/lib/anilist/entries.utils";
import AniListAccountModals from "@/routes/components/anilist/secondary/account.modals";
import AniListExploreModals from "@/routes/components/anilist/secondary/explore.modals";
import type { ExtraModalsProps } from "@/types/anilist/secondary";

function AniListExtraModals(props: ExtraModalsProps) {
  const watchedIds = collectWatchedIds(props.lists);

  return (
    <>
      <AniListAccountModals {...props} watchedIds={watchedIds} />
      <AniListExploreModals {...props} />
    </>
  );
}

export default AniListExtraModals;
