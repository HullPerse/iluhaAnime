import { ScoreGlyph } from "@/components/shared/score.glyph.component";
import { scoreIconFor } from "@/lib/anilist/anilist.score.utils";

export function FriendScoreIcon({ score }: { score: number | null }) {
  return <ScoreGlyph icon={scoreIconFor("POINT_3", score)} />;
}
