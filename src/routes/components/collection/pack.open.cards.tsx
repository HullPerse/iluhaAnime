import { useCell } from "@hullperse/hp_utils/react";
import { SkipForward } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { PACK_INTRO_MS } from "@/config/cards/pack.config";
import { usePackIntroAnimation } from "@/hooks/cards/pack.intro.hook";
import { packImageUrls } from "@/lib/cards/pack.utils";
import { useCardsImageProxy } from "@/hooks/cards/image.proxy.hook";
import { useCardTilt } from "@/hooks/cards/tilt.hook";
import {
  cancelRemoteImgQueue,
  prefetchRemoteImages,
  setRemoteImageScope,
} from "@/hooks/remote.image.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { settingsAtoms } from "@/store/settings.store";
import type { OpenedCard } from "@/types/api/cards";
import type { PackOpeningPhase } from "@/types/ui/collection";

import PackArt from "@/routes/components/collection/pack.art.cards";
import Reveal from "@/routes/components/collection/reveal.cards";

const EMPTY_PACK: readonly OpenedCard[] = [];

function PackOpen({
  cards: opened,
  packKind = "default",
  value = 0,
  onClose,
  introMs = PACK_INTRO_MS,
  chosenSlot = null,
  claiming = false,
  choiceError = false,
  onChoose,
  pendingContent,
  canClose,
}: {
  cards?: readonly OpenedCard[];
  packKind?: string;
  value?: number;
  onClose: () => void;
  introMs?: number;
  chosenSlot?: number | null;
  claiming?: boolean;
  choiceError?: boolean;
  onChoose?: (slot: number) => void;
  pendingContent?: ReactNode;
  canClose?: () => boolean;
}) {
  const {
    t,
    tilt,
    phase,
    flipped,
    packRef,
    pending,
    cards,
    flip,
    skipIntro,
    skip,
    allFlipped,
    choosing,
    activeChoice,
    skipLabel,
    rows,
  } = useLogicPart1({ opened, introMs, chosenSlot, choiceError, claiming, onChoose });

  const card = (item: OpenedCard, index: number, sourcePlacement: "above" | "below") => {
    const discarded = activeChoice !== null && activeChoice !== index;
    const picked = activeChoice === index;

    return (
      <div
        className="cards-reveal-card"
        key={`${item.kind}:${item.entityId}:${index}`}
        data-choice={choosing ? "true" : undefined}
        data-discarded={discarded ? "true" : undefined}
        data-picked={picked ? "true" : undefined}
      >
        <Reveal
          card={item}
          index={index}
          flipped={flipped.has(index)}
          onFlip={flip}
          sourcePlacement={sourcePlacement}
        />
      </div>
    );
  };

  return (
    <Modal
      header={t("collection.open.title")}
      headerActions={
        choosing || pending ? undefined : (
          <Button
            size="icon"
            className="size-5"
            hint={skipLabel}
            disabled={phase === "reveal" && allFlipped}
            onClick={skip}
          >
            <SkipForward className="size-3" />
          </Button>
        )
      }
      onClose={onClose}
      canClose={canClose}
      width={pending ? "xl" : "2xl"}
      style={pending ? undefined : { maxHeight: "calc(100% - 1rem)" }}
      contentClassName={pending ? undefined : "gap-3"}
    >
      <renderParts.part1
        pending={pending}
        pendingContent={pendingContent}
        phase={phase}
        packRef={packRef}
        t={t}
        skipIntro={skipIntro}
        packKind={packKind}
        cards={cards}
      />

      <renderParts.part2
        pending={pending}
        phase={phase}
        tilt={tilt}
        rows={rows}
        card={card}
        allFlipped={allFlipped}
        value={value}
        choosing={choosing}
        choiceError={choiceError}
        t={t}
        onClose={onClose}
      />
    </Modal>
  );
}

export default PackOpen;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  pending,
  pendingContent,
  phase,
  packRef,
  t,
  skipIntro,
  packKind,
  cards,
}: {
  pending: boolean;
  pendingContent: React.ReactNode;
  phase: import("@/types/ui/collection").PackOpeningPhase;
  packRef: React.RefObject<HTMLButtonElement | null>;
  t: ReturnType<typeof useI18n>["t"];
  skipIntro: () => void;
  packKind: string;
  cards: readonly import("@/types/api/cards").OpenedCard[];
}) {
  return (
    <>
      {pending && pendingContent}
      {!pending && phase === "intro" && (
        <div className="flex min-h-96 flex-col items-center justify-center gap-4 p-4">
          <Button
            variant="bare"
            size="none"
            ref={packRef}
            className="cards-pack-intro border-0 bg-transparent p-0"
            aria-label={t("collection.open.intro")}
            data-testid="pack-intro"
            onClick={skipIntro}
          >
            <PackArt packKind={packKind} size={cards.length} />
          </Button>
        </div>
      )}
    </>
  );
}

function renderPart2({
  pending,
  phase,
  tilt,
  rows,
  card,
  allFlipped,
  value,
  choosing,
  choiceError,
  t,
  onClose,
}: {
  pending: boolean;
  phase: import("@/types/ui/collection").PackOpeningPhase;
  tilt: {
    onPointerLeave: (event: React.PointerEvent<HTMLElement>) => void;
    onPointerMove: import("@/types/core/pacer").PacedCallback<
      [event: React.PointerEvent<HTMLElement>]
    >;
  };
  rows: import("@/types/api/cards").OpenedCard[][];
  card: (
    item: import("@/types/api/cards").OpenedCard,
    index: number,
    sourcePlacement: "above" | "below",
  ) => React.JSX.Element;
  allFlipped: boolean;
  value: number;
  choosing: boolean;
  choiceError: boolean;
  t: ReturnType<typeof useI18n>["t"];
  onClose: () => void;
}) {
  return (
    !pending &&
    phase === "reveal" && (
      <div className="flex w-full flex-col gap-3">
        <div className="cards-reveal-stage" {...tilt}>
          {rows.map((row, rowIndex) => (
            <div className="cards-reveal-row" data-testid="reveal-row" key={rowIndex}>
              {row.map((item, columnIndex) =>
                card(
                  item,
                  rowIndex * 4 + columnIndex,
                  rowIndex < rows.length - 1 ? "below" : "above",
                ),
              )}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="windows95-text flex items-center gap-1 font-bold" aria-live="polite">
            {allFlipped && value > 0 && (
              <>
                <img src="/money.png" alt="" className="chubrik-icon" />
                <span className="tabular-nums">+{value}</span>
              </>
            )}

            {choosing && choiceError && (
              <span className="text-destructive font-normal" role="alert">
                {t("collection.open.choice.error")}
              </span>
            )}
          </span>
          <Button className="h-6 px-2 text-xs" disabled={!allFlipped} onClick={onClose}>
            {t("collection.open.done")}
          </Button>
        </div>
      </div>
    )
  );
}

function useLogicPart1({
  opened,
  introMs,
  chosenSlot,
  choiceError,
  claiming,
  onChoose,
}: {
  opened: readonly import("@/types/api/cards").OpenedCard[] | undefined;
  introMs: number;
  chosenSlot: number | null;
  choiceError: boolean;
  claiming: boolean;
  onChoose: ((slot: number) => void) | undefined;
}) {
  const { t } = useI18n();
  const imageProxy = useCardsImageProxy();
  const enableAnimations = useCell(settingsAtoms.enableAnimations);
  const tilt = useCardTilt(enableAnimations);
  const [phase, setPhase] = useState<PackOpeningPhase>("intro");
  const [introFinished, setIntroFinished] = useState<boolean>(false);
  const [imagesReady, setImagesReady] = useState<boolean>(false);
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set());
  const [pendingChoice, setPendingChoice] = useState<number | null>(null);
  const choiceInFlight = useRef<boolean>(false);
  const packRef = useRef<HTMLButtonElement>(null);
  const pending = opened === undefined;
  const cards = opened ?? EMPTY_PACK;
  const flipped = chosenSlot !== null ? new Set(cards.map((_, index) => index)) : revealed;
  const images = useMemo<string[]>(() => packImageUrls(cards), [cards]);

  useEffect(() => {
    if (pending) return;
    setImagesReady(false);
    setRemoteImageScope(images);
    let cancelled = false;
    prefetchRemoteImages(images, imageProxy)
      .then(() => {
        if (!cancelled) setImagesReady(true);

        return null;
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      setRemoteImageScope(null);
      cancelRemoteImgQueue();
    };
  }, [imageProxy, images, pending]);

  usePackIntroAnimation(enableAnimations && !pending, introMs, packRef, setIntroFinished);

  useEffect(() => {
    const condition = !pending && phase === "intro" && introFinished && imagesReady;

    if (condition) setPhase("reveal");
  }, [phase, introFinished, imagesReady, pending]);

  useEffect(() => {
    if (!choiceError) return;
    choiceInFlight.current = false;
    setPendingChoice(null);
  }, [choiceError]);

  const flip = (index: number) => {
    if (choosing && chosenSlot === null) {
      if (claiming || choiceInFlight.current) return;
      choiceInFlight.current = true;
      setRevealed(new Set(cards.map((_, cardIndex) => cardIndex)));
      setPendingChoice(index);
      onChoose?.(index);

      return;
    }

    setRevealed((current) => {
      if (current.has(index)) return current;
      const next = new Set(current);
      next.add(index);

      return next;
    });
  };

  const skipIntro = () => {
    packRef.current?.getAnimations?.().forEach((animation) => animation.cancel());
    setIntroFinished(true);
    setPhase("reveal");
  };

  const skip = () => {
    if (phase === "intro") {
      skipIntro();

      return;
    }

    setRevealed(new Set(cards.map((_, index) => index)));
  };

  const allFlipped = cards.length > 0 && flipped.size === cards.length;
  const choosing = onChoose !== undefined;
  const activeChoice = chosenSlot ?? (choiceError ? null : pendingChoice);
  const skipLabel = phase === "intro" ? t("collection.skip") : t("collection.open.revealAll");
  const rows = [cards.slice(0, 4), cards.slice(4)].filter((row) => row.length > 0);

  return {
    t,
    tilt,
    phase,
    flipped,
    packRef,
    pending,
    cards,
    flip,
    skipIntro,
    skip,
    allFlipped,
    choosing,
    activeChoice,
    skipLabel,
    rows,
  };
}
