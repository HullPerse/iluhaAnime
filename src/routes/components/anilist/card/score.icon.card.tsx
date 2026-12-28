import { ScoreGlyph } from "@/components/shared/score.glyph.component";
import { parseScoreFormat, scoreIconFor } from "@/lib/anilist/anilist.score.utils";

export function ScoreIcon({
  format,
  score,
}: {
  format: ReturnType<typeof parseScoreFormat>;
  score: number;
}) {
  return <ScoreGlyph icon={scoreIconFor(format, score)} />;
}
