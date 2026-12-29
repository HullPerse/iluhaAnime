import { useAnilistRoute } from "@/hooks/anilist/route/root.hook";

import { AniListRouteContent } from "@/routes/components/anilist/route/content.anilist";
import { AniListRouteHeader } from "@/routes/components/anilist/route/header.anilist";
import { AniListRouteModals } from "@/routes/components/anilist/route/modals.anilist";

function AnilistRoute() {
  const state = useAnilistRoute();

  return (
    <div className="flex h-full w-full flex-col gap-1">
      <AniListRouteHeader state={state} />
      <AniListRouteContent state={state} />
      <AniListRouteModals state={state} />
    </div>
  );
}

export default AnilistRoute;
