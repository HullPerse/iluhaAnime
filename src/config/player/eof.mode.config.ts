import { createMatch } from "@hullperse/hp_utils/match";
import type { EndOfFileMode } from "@/types/player/video.player";

export const getEofModeMpvProps = createMatch<EndOfFileMode>().exhaustive({
  none: { keepOpen: "always", loopFile: "no", loopPlaylist: "no" },
  pause: { keepOpen: "yes", loopFile: "no", loopPlaylist: "no" },
  next: { keepOpen: "no", loopFile: "no", loopPlaylist: "no" },
  repeat: { keepOpen: "no", loopFile: "inf", loopPlaylist: "no" },
});
