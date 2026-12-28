import type { AniListOverlayContext, AniListOverlayScreen } from "@/types/anilist/anilist.ui";

import { AnimeScreen } from "@/routes/components/anilist/detail/anime.screen.detail";
import { CharacterScreen } from "@/routes/components/anilist/detail/character.screen.detail";
import { StaffScreen } from "@/routes/components/anilist/detail/staff.screen.detail";
import { StudioScreen } from "@/routes/components/anilist/detail/studio.screen.detail";

export function OverlayScreens({
  current,
  context,
}: {
  current: AniListOverlayScreen;
  context: AniListOverlayContext;
}) {
  if (current.kind === "character") return <CharacterScreen screen={current} context={context} />;

  if (current.kind === "staff") return <StaffScreen screen={current} context={context} />;

  if (current.kind === "studio") return <StudioScreen screen={current} context={context} />;

  return <AnimeScreen screen={current} context={context} />;
}
