import { createMatch } from "@hullperse/hp_utils/match";
import { getCardRarityLabel } from "@/config/cards/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { CardRarity } from "@/types/api/cards";

const getRarityPips = createMatch<CardRarity>().exhaustive({
  junk: 1,
  common: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
});

function RarityBadge({ rarity }: { rarity: CardRarity }) {
  const { t } = useI18n();
  const label = t(getCardRarityLabel(rarity));
  const filled = getRarityPips(rarity);

  return (
    <span className="cards-meta" aria-label={label}>
      <span className="windows95-text text-hint">{label}</span>
      <span className="cards-pips" aria-hidden>
        {Array.from({ length: 5 }, (_, index) => (
          <span key={index} className="cards-pip" data-on={index < filled} />
        ))}
      </span>
    </span>
  );
}

export default RarityBadge;
