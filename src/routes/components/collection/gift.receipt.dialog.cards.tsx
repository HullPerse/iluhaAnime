import { useCallback, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { useCardsMutations } from "@/hooks/cards/mutations.hook";
import { useCardsGifts } from "@/hooks/cards/queries.hook";
import { useI18n } from "@/hooks/i18n.hook";
import type { GiftItem } from "@/types/api/cards";
import type { GiftReceiptDeepLink } from "@/types/core/deeplink";

import GiftReceiptResult from "@/routes/components/collection/gift.receipt.result.cards";

function GiftReceiptDialog({
  receipt,
  onClose,
}: {
  receipt: GiftReceiptDeepLink;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const markClaimed = useCardsMutations().markGiftClaimed;
  const gifts = useCardsGifts();
  const [confirmedGift, setConfirmedGift] = useState<GiftItem | null>(null);
  const outboxGift = gifts.data?.find((gift) => gift.id === receipt.giftId) ?? null;
  const gift = confirmedGift ?? outboxGift;

  const handleMutate = useCallback<() => void>(
    () => markClaimed.mutate(receipt.giftId, { onSuccess: setConfirmedGift }),
    [markClaimed, receipt, setConfirmedGift],
  );
  const handleConfirm = useCallback<() => void>(
    () => markClaimed.mutate(receipt.giftId, { onSuccess: setConfirmedGift }),
    [markClaimed, receipt, setConfirmedGift],
  );

  return (
    <Modal
      header={t("collection.gift.receipt.title")}
      onClose={onClose}
      width="md"
      contentClassName="p-0"
    >
      {gift === null ? (
        <div className="flex w-full flex-col gap-2 p-2">
          <p className="windows95-text text-hint m-0">{t("collection.gift.receipt.confirm")}</p>
          <p className="windows95-text text-hint m-0 text-xs">
            {t("collection.gift.receipt.effect")}
          </p>
          {markClaimed.isError && (
            <p className="windows95-text text-destructive m-0" role="alert">
              {t("collection.gift.receipt.error")}
            </p>
          )}
          <div className="flex justify-end gap-1">
            <Button className="h-6 px-2 text-xs" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              className="h-6 px-2 text-xs"
              loading={markClaimed.isPending}
              onClick={handleMutate}
            >
              {t("collection.gift.receipt.action")}
            </Button>
          </div>
        </div>
      ) : (
        <GiftReceiptResult
          gift={gift}
          confirmed={confirmedGift !== null}
          pending={markClaimed.isPending}
          error={markClaimed.isError}
          onConfirm={handleConfirm}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

export default GiftReceiptDialog;
