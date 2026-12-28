import { useCell } from "@hullperse/hp_utils/react";
import { isError } from "@hullperse/hp_utils/is";
import { useCallback, useEffect, useState } from "react";

import { TabLoader } from "@/components/shared/loader/tab.loader";
import { Button } from "@/components/ui/button.component";
import { useCardsMutations } from "@/hooks/cards/mutations.hook";
import { useCardsPacks, useCardsShell, useCardsStarterStatus } from "@/hooks/cards/queries.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { showError, showInfo } from "@/lib/core/ui/notification.utils";
import {
  cardsAtoms,
  setCardsAlbumNewSince,
  setCardsAlbumReadAt,
  setCardsPacksNewSince,
  setCardsPacksReadAt,
} from "@/store/cards.store";
import { consumeGiftDeepLink, consumeGiftLink, deeplinkAtoms } from "@/store/deeplink.store";
import type { StarterStatus } from "@/types/api/cards";

import AlbumCards from "@/routes/components/collection/album/view.album";
import GameCards from "@/routes/components/collection/game.cards";
import GiftDialog from "@/routes/components/collection/gift.dialog.cards";
import GiftReceiptDialog from "@/routes/components/collection/gift.receipt.dialog.cards";
import GiftsCards from "@/routes/components/collection/gifts.cards";
import PacksCards from "@/routes/components/collection/packs.cards";
import PreparePacksDialog from "@/routes/components/collection/prepare.packs.cards";
import ShopCards from "@/routes/components/collection/shop.cards";
import TabsCards from "@/routes/components/collection/tabs.cards";

const NEW_BADGE_MS = 5_000;

function isStarterEligible(
  claimed: boolean,
  bootstrapGranted: boolean | undefined,
  starter: StarterStatus | undefined,
): boolean {
  return (
    !claimed &&
    bootstrapGranted !== true &&
    starter !== undefined &&
    starter.connected &&
    starter.userId > 0 &&
    starter.completed > 0 &&
    !starter.granted
  );
}

function CollectionShell() {
  const { t } = useI18n();
  const tab = useCell(cardsAtoms.tab);
  const gift = useCell(deeplinkAtoms.giftTarget);
  const giftReceipt = useCell(deeplinkAtoms.giftReceiptTarget);
  const online = useOnlineStatus();
  const bootstrap = useCardsShell();
  const packs = useCardsPacks();
  const starterStatus = useCardsStarterStatus();
  const { grantStarter, markSeen } = useCardsMutations();
  const [starterClaimed, setStarterClaimed] = useState<boolean>(false);
  const [seenReady, setSeenReady] = useState<boolean>(false);
  const [prepareOpen, setPrepareOpen] = useState<boolean>(false);
  const queuedPacks = (packs.data ?? []).filter(
    (pack) => pack.openedAt === null && pack.contentsState !== "ready",
  ).length;
  const markSeenMutate = markSeen.mutate;

  useEffect(() => {
    const seen = bootstrap.data?.seen;

    if (seen === undefined || seenReady) return;
    const now = Math.floor(Date.now() / 1000);
    const packsSeen = Math.max(seen.packsReadAt, Math.min(cardsAtoms.packsReadAt.get(), now));
    const albumSeen = Math.max(seen.albumReadAt, Math.min(cardsAtoms.albumReadAt.get(), now));
    setCardsPacksReadAt(packsSeen);
    setCardsAlbumReadAt(albumSeen);
    setCardsPacksNewSince(packsSeen);
    setCardsAlbumNewSince(albumSeen);
    setSeenReady(true);

    if (packsSeen > seen.packsReadAt) markSeenMutate({ tab: "packs", at: packsSeen });

    if (albumSeen > seen.albumReadAt) markSeenMutate({ tab: "album", at: albumSeen });
  }, [bootstrap.data?.seen, seenReady, markSeenMutate]);

  useEffect(() => {
    if (!seenReady) return;

    if (tab !== "packs" && tab !== "album") return;
    const now = Math.floor(Date.now() / 1000);
    const previous = tab === "packs" ? cardsAtoms.packsReadAt.get() : cardsAtoms.albumReadAt.get();

    if (tab === "packs") setCardsPacksNewSince(previous);
    else setCardsAlbumNewSince(previous);
    markSeenMutate({ tab });
    const timer = window.setTimeout(() => {
      if (tab === "packs") setCardsPacksNewSince(now + 1);
      else setCardsAlbumNewSince(now + 1);
    }, NEW_BADGE_MS);

    return () => window.clearTimeout(timer);
  }, [tab, seenReady, markSeenMutate]);

  let body;

  if (bootstrap.isPending) {
    body = <TabLoader className="min-h-48 flex-1" />;
  } else if (bootstrap.isError) {
    body = (
      <section className="flex flex-1 flex-col items-center justify-center gap-2 p-6">
        <span className="windows95-text text-destructive text-center" role="alert">
          {t("collection.error")}
        </span>
        <Button onClick={() => ignore(bootstrap.refetch())}>{t("collection.retry")}</Button>
      </section>
    );
  } else if (!seenReady) {
    body = <TabLoader className="min-h-48 flex-1" />;
  } else if (tab === "game") {
    body = <GameCards />;
  } else if (tab === "album") {
    body = <AlbumCards />;
  } else if (tab === "shop") {
    body = <ShopCards />;
  } else if (tab === "gifts") {
    body = <GiftsCards />;
  } else {
    body = <PacksCards />;
  }

  const starter = starterStatus.data;
  const starterEligible = isStarterEligible(
    starterClaimed,
    bootstrap.data?.bootstrap.starterGranted,
    starter,
  );

  const handleSetPrepareOpen = useCallback<() => void>(
    () => setPrepareOpen(true),
    [setPrepareOpen],
  );
  const handleClick = useCallback<() => void>(() => {
    if (starter === undefined) return;
    grantStarter.mutate(starter.userId, {
      onSuccess: (result) => {
        setStarterClaimed(true);
        showInfo(
          t(result.granted ? "collection.starter.done" : "collection.starter.already", {
            count: result.packs,
          }),
        );
      },
      onError: (error) => {
        showError(
          t("common.error"),
          isError(error) ? error.message : t("collection.starter.error"),
        );
      },
    });
  }, [starter, grantStarter, setStarterClaimed, t]);
  const handleClose = useCallback<() => void>(() => setPrepareOpen(false), [setPrepareOpen]);

  return (
    <div className="flex h-full w-full gap-1 overflow-hidden">
      <renderParts.part1
        packs={packs}
        queuedPacks={queuedPacks}
        t={t}
        handleSetPrepareOpen={handleSetPrepareOpen}
        starterEligible={starterEligible}
        grantStarter={grantStarter}
        handleClick={handleClick}
        bootstrap={bootstrap}
        online={online}
        body={body}
        prepareOpen={prepareOpen}
        handleClose={handleClose}
      />
      <renderParts.part2 gift={gift} giftReceipt={giftReceipt} />
    </div>
  );
}

export default CollectionShell;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  packs,
  queuedPacks,
  t,
  handleSetPrepareOpen,
  starterEligible,
  grantStarter,
  handleClick,
  bootstrap,
  online,
  body,
  prepareOpen,
  handleClose,
}: {
  packs: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/api/cards").CardPackRow[],
    Error
  >;
  queuedPacks: number;
  t: ReturnType<typeof useI18n>["t"];
  handleSetPrepareOpen: () => void;
  starterEligible: boolean;
  grantStarter: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/cards").GrantResult,
    Error,
    number,
    unknown
  >;
  handleClick: () => void;
  bootstrap: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/api/cards").CardsShell,
    Error
  >;
  online: boolean;
  body: React.JSX.Element;
  prepareOpen: boolean;
  handleClose: () => void;
}) {
  return (
    <>
      <aside className="windows95-border bg-field flex w-44 shrink-0 [scrollbar-gutter:stable] flex-col gap-1 overflow-y-auto p-1">
        <TabsCards />
        <div className="border-muted mt-auto flex flex-col gap-1 border-t pt-1">
          {packs.isSuccess && queuedPacks > 0 && (
            <Button
              className="h-6 w-full justify-start text-xs"
              data-testid="collection-prepare-packs"
              hint={t("collection.packs.queue", { count: queuedPacks })}
              aria-label={`${t("collection.packs.prepare.action")}: ${t("collection.packs.queue", {
                count: queuedPacks,
              })}`}
              onClick={handleSetPrepareOpen}
            >
              {t("collection.packs.prepare.action")}
            </Button>
          )}
          {starterEligible && (
            <Button
              className="h-6 w-full justify-start text-xs"
              hint={t("collection.starter.hint")}
              aria-label={t("collection.starter.claim")}
              disabled={grantStarter.isPending}
              loading={grantStarter.isPending}
              onClick={handleClick}
            >
              {t("collection.starter.claim")}
            </Button>
          )}
          {bootstrap.data && (
            <div
              className="windows95-border bg-primary flex items-center justify-between gap-2 px-2 py-1"
              title={t("collection.wallet")}
              aria-label={`${t("collection.wallet")}: ${bootstrap.data.bootstrap.wallet}`}
            >
              <span className="windows95-text text-hint min-w-0 truncate">
                {t("collection.wallet")}
              </span>
              <span className="windows95-text flex shrink-0 items-center gap-1 font-bold">
                <img src="/money.png" alt="" className="chubrik-icon" />
                <span className="tabular-nums">{bootstrap.data.bootstrap.wallet}</span>
              </span>
            </div>
          )}
        </div>
      </aside>
      <section className="windows95-border bg-primary flex min-h-0 min-w-0 flex-1 flex-col gap-1 overflow-hidden p-1">
        {!online && (
          <div className="windows95-border bg-field text-hint windows95-text shrink-0 px-2 py-1">
            {t("collection.offline")}
          </div>
        )}
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden">{body}</section>
      </section>
      {prepareOpen && <PreparePacksDialog autoStart onClose={handleClose} />}
    </>
  );
}

function renderPart2({
  gift,
  giftReceipt,
}: {
  gift: import("@/types/core/deeplink").CardGiftDeepLink | null;
  giftReceipt: import("@/types/core/deeplink").GiftReceiptDeepLink | null;
}) {
  return (
    <>
      {gift !== null && <GiftDialog gift={gift} onClose={consumeGiftDeepLink} />}
      {giftReceipt !== null && (
        <GiftReceiptDialog receipt={giftReceipt} onClose={consumeGiftLink} />
      )}
    </>
  );
}
