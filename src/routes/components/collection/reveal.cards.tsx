import { useCallback, useState } from "react";

import { useCardsImageProxy } from "@/hooks/cards/image.proxy.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useRemoteImageStatus } from "@/hooks/remote.image.hook";
import type { OpenedCard } from "@/types/api/cards";

import { Button } from "@/components/ui/button.component";
import CardBack from "@/routes/components/collection/card.back.cards";
import CardFace from "@/routes/components/collection/card.face.cards";

function Reveal({
  card,
  index,
  flipped,
  onFlip,
  sourcePlacement = "below",
}: {
  card: OpenedCard;
  index: number;
  flipped: boolean;
  onFlip: (index: number) => void;
  sourcePlacement?: "above" | "below";
}) {
  const { t } = useI18n();

  const [hoverReady, setHoverReady] = useState<boolean>(false);

  const title = card.title.trim() === "" ? t("collection.detail.unknown.title") : card.title;
  const sourceTitle = card.collectionTitle?.trim() ?? "";
  const hasSource = flipped && card.kind === "character" && sourceTitle !== "";
  const imageProxy = useCardsImageProxy();
  const sourceCover = useRemoteImageStatus(
    card.kind === "character" ? card.collectionCoverUrl : null,
    imageProxy,
  );
  const sourceCoverSrc = sourceCover.src ?? (sourceCover.failed ? card.collectionCoverUrl : null);
  const sourceLabel =
    card.collectionAnimeId === null
      ? t("collection.reveal.source.manga")
      : t("collection.reveal.source");

  const handleFlip = useCallback<() => void>(() => onFlip(index), [onFlip, index]);
  const handlePointerMove = useCallback<() => void>(() => {
    if (flipped) setHoverReady(true);
  }, [flipped, setHoverReady]);
  const handleSetHoverReady = useCallback<() => void>(() => setHoverReady(false), [setHoverReady]);

  return (
    <Button
      variant="bare"
      size="none"
      className="cards-flip"
      data-flipped={flipped}
      data-hover-ready={hoverReady}
      data-source-placement={sourcePlacement}
      data-testid={`card-flip-${index}`}
      aria-label={`${t("collection.reveal.card")}: ${title}`}
      aria-pressed={flipped}
      onClick={handleFlip}
      onPointerMove={handlePointerMove}
      onPointerLeave={handleSetHoverReady}
    >
      <div className="cards-flip-inner">
        <div className="cards-face-front" aria-hidden={!flipped}>
          <CardFace card={card} />
        </div>
        <div className="cards-face-back" aria-hidden={flipped}>
          <CardBack rarity={card.rarity} />
        </div>
      </div>
      {hasSource && (
        <span className="cards-reveal-source" data-testid="card-source">
          <span className="cards-reveal-source-cover">
            {sourceCoverSrc !== null && sourceCoverSrc !== "" && (
              <img src={sourceCoverSrc} alt="" loading="eager" referrerPolicy="no-referrer" />
            )}
          </span>
          <span className="cards-reveal-source-copy">
            <span className="cards-reveal-source-label">{sourceLabel}</span>
            <strong className="cards-reveal-source-title">{sourceTitle}</strong>
          </span>
        </span>
      )}
    </Button>
  );
}

export default Reveal;
