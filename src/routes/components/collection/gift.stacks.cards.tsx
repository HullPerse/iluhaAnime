import { getCardRarityLabel, getCardVariantLabel } from "@/config/cards/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { GiftStack } from "@/types/ui/collection";

function GiftStacks({ cards }: { cards: readonly GiftStack[] }) {
  const { t } = useI18n();

  return (
    <div className="cards-gift-detail-stacks">
      <span className="cards-gift-detail-label">{t("collection.gift.contents")}</span>
      <ul>
        {cards.map((card) => (
          <li key={`${card.rarity}-${card.variant}`} className="cards-gift-detail-stack">
            <span>
              {t(getCardRarityLabel(card.rarity))} / {t(getCardVariantLabel(card.variant))}
            </span>
            <span className="tabular-nums">×{card.copies}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default GiftStacks;
