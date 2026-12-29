import type { useAnilistRoute } from "@/hooks/anilist/route/root.hook";

type AnilistRouteState = ReturnType<typeof useAnilistRoute>;

export interface AnilistRouteProps {
  state: AnilistRouteState;
}
