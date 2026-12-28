import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { attempt } from "@hullperse/hp_utils/attempt";
import { useCallback, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { useCardsMutations } from "@/hooks/cards/mutations.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { displayCard, giftSource } from "@/lib/cards/gift.display.utils";
import { buildGiftLink } from "@/lib/cards/gift.utils";
import type { GiftCard } from "@/types/api/cards";
import type { CardGiftDeepLink } from "@/types/core/deeplink";

import CardBack from "@/routes/components/collection/card.back.cards";
import CardFace from "@/routes/components/collection/card.face.cards";
import CardSpin from "@/routes/components/collection/card.spin.cards";
import GiftClaimedView from "@/routes/components/collection/gift.claimed.view.cards";
import GiftClaimForm from "@/routes/components/collection/gift.claim.form.cards";
import GiftHeader from "@/routes/components/collection/gift.header.cards";

function GiftDialog({ gift, onClose }: { gift: CardGiftDeepLink; onClose: () => void }) {
  const { t } = useI18n();
  const claim = useCardsMutations().claimGift;
  const [claimed, setClaimed] = useState<GiftCard[] | null>(null);
  const [receiptCopied, setReceiptCopied] = useState<boolean>(false);
  const [receiptError, setReceiptError] = useState<boolean>(false);
  const receiptLink = buildGiftLink(gift.giftId);
  const claimedCard = claimed?.[0] ?? null;
  const shownCard = displayCard(gift, claimedCard);

  const copyReceipt = async () => {
    const [, error] = await attempt(writeText(receiptLink));
    setReceiptCopied(error === null);
    setReceiptError(error !== null);
  };

  const handleMutate = useCallback<() => void>(
    () =>
      claim.mutate(
        {
          giftId: gift.giftId,
          kind: gift.kind,
          entityId: gift.entityId,
          cards: gift.cards,
        },
        { onSuccess: setClaimed },
      ),
    [claim, gift, setClaimed],
  );

  return (
    <Modal header={t("collection.gift")} onClose={onClose} width="lg" contentClassName="p-0">
      <div className="cards-detail cards-gift-detail">
        <div className="cards-detail-left">
          <CardSpin
            front={
              shownCard === null ? (
                <CardBack rarity={gift.cards[0]?.rarity ?? "common"} />
              ) : (
                <CardFace card={shownCard} tilt="restrained" />
              )
            }
            back={<CardBack rarity={shownCard?.rarity ?? gift.cards[0]?.rarity ?? "common"} />}
          />
        </div>

        <div className="cards-detail-body">
          <GiftHeader
            gift={gift}
            claimed={claimed}
            card={shownCard}
            source={giftSource(gift, claimed, claimedCard)}
          />

          {claimed === null ? (
            <GiftClaimForm
              gift={gift}
              claiming={claim.isPending}
              claimError={claim.isError}
              onClose={onClose}
              onClaim={handleMutate}
            />
          ) : (
            <GiftClaimedView
              claimed={claimed}
              claimedCard={claimedCard}
              receiptLink={receiptLink}
              receiptCopied={receiptCopied}
              receiptError={receiptError}
              onCopyReceipt={copyReceipt}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}

export default GiftDialog;
