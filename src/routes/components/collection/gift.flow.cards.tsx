import type { FocusEvent as ReactFocusEvent } from "react";
import { useCallback, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { useCardsMutations } from "@/hooks/cards/mutations.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { giftItemLink } from "@/lib/cards/gift.utils";
import type { CollectionItem } from "@/types/api/cards";
import { Input } from "@/components/ui/input.component";

import CopyLinkButton from "@/routes/components/collection/copy.link.button.cards";

const handleSelect: (event: ReactFocusEvent<HTMLInputElement, Element>) => void = (event) =>
  event.currentTarget.select();

function GiftFlow({
  item,
  onBack,
  onClose,
}: {
  item: CollectionItem;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const gift = useCardsMutations().createGift;
  const [link, setLink] = useState<string>("");
  const [copyError, setCopyError] = useState<boolean>(false);
  const created = link !== "";

  const create = () => {
    setCopyError(false);
    gift.mutate(
      {
        kind: item.kind,
        entityId: item.entityId,
      },
      {
        onSuccess: (result) => {
          setLink(giftItemLink(result));
        },
      },
    );
  };

  const handleSetCopyError = useCallback<() => void>(() => setCopyError(false), [setCopyError]);
  const handleError = useCallback<() => void>(() => setCopyError(true), [setCopyError]);

  return (
    <Modal
      header={link === "" ? t("collection.gift.confirm.title") : t("collection.gift.created.title")}
      onBack={created ? onClose : onBack}
      onClose={onClose}
      width="sm"
    >
      {link === "" ? (
        <div className="flex w-full flex-col gap-2">
          <p className="windows95-text text-text m-0">
            {t("collection.gift.confirm.message", { title: item.title })}
          </p>
          {gift.isPending && (
            <p className="windows95-text text-hint m-0" role="status">
              {t("collection.gift.create.pending")}
            </p>
          )}
          {gift.isError && (
            <p className="windows95-text text-destructive m-0" role="alert">
              {t("collection.gift.create.error")}
            </p>
          )}
          <div className="flex justify-end gap-1">
            <Button className="h-6 px-2 text-xs" onClick={onBack} disabled={gift.isPending}>
              {t("common.cancel")}
            </Button>
            <Button className="h-6 px-2 text-xs" loading={gift.isPending} onClick={create}>
              {t("collection.gift.confirm.action")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex w-full flex-col gap-2">
          <p className="windows95-text text-hint m-0">{t("collection.gift.created")}</p>
          <div className="flex items-center gap-1">
            <Input
              className="text-text windows95-text min-w-0 flex-1 px-1 py-0.5"
              value={link}
              readOnly
              aria-label={t("collection.gift.link")}
              onFocus={handleSelect}
            />
            <CopyLinkButton value={link} onCopied={handleSetCopyError} onError={handleError} />
          </div>
          {copyError && (
            <span className="windows95-text text-destructive" role="alert">
              {t("collection.gift.copy.error")}
            </span>
          )}
          <div className="flex justify-end">
            <Button className="h-6 px-2 text-xs" onClick={onClose}>
              {t("common.close")}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default GiftFlow;
