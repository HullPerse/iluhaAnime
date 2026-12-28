import type { SyntheticEvent } from "react";
import { cn } from "cn";
import { useCell } from "@hullperse/hp_utils/react";
import { createMatch } from "@hullperse/hp_utils/match";
import { Heart } from "lucide-react";
import { memo } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import ImageComponent from "@/components/ui/image.component";
import DitherCanvas from "@/components/shared/dither.component";
import { getCardKindLabel, getCardRarityLabel } from "@/config/cards/labels.config";
import { DITHER_PRESETS } from "@/config/graphics/dither.config";
import { useCardsImageProxy } from "@/hooks/cards/image.proxy.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useRemoteImageStatus } from "@/hooks/remote.image.hook";
import { isAniListPlaceholder } from "@/lib/anilist/image.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { CardRarity } from "@/types/api/cards";
import type { CardFaceItem } from "@/types/ui/collection";

import RarityBadge from "@/routes/components/collection/rarity.badge.cards";
import StudioCollage from "@/routes/components/collection/studio.collage.cards";

const getRarityClass = createMatch<CardRarity>().exhaustive({
  junk: "cards-rarity-junk",
  common: "cards-rarity-common",
  rare: "cards-rarity-rare",
  epic: "cards-rarity-epic",
  legendary: "cards-rarity-legendary",
});

const getRarityRank = createMatch<CardRarity>().exhaustive({
  junk: 0,
  common: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
});

const handleError: (event: SyntheticEvent<HTMLImageElement, Event>) => void = (event) => {
  event.currentTarget.style.display = "none";
};

const renderParts = { part1: renderPart1 };
function CardFace({
  card,
  className,
  tilt = "restrained",
  onPointerLeave,
}: {
  card: CardFaceItem;
  className?: string;
  tilt?: "restrained" | "full";
  onPointerLeave?: (event: ReactPointerEvent<HTMLElement>) => void;
}) {
  const { t } = useI18n();
  const cardImageFill = useCell(settingsAtoms.cardImageFill);
  const ditherPreset =
    card.variant === "cursed" ? DITHER_PRESETS.find((preset) => preset.id === "crt") : undefined;
  const imageFit =
    cardImageFill || card.kind === "anime" || card.kind === "manga" ? "cover" : "contain";
  const imageProxy = useCardsImageProxy();
  const title = card.title.trim() === "" ? t("collection.detail.unknown.title") : card.title;
  const remoteImage =
    card.kind === "studio" || isAniListPlaceholder(card.imageUrl) ? null : card.imageUrl;
  const { src: cachedImage, failed: imageFailed } = useRemoteImageStatus(remoteImage, imageProxy);
  const imageSrc = cachedImage ?? (imageFailed ? remoteImage : null);
  const holoAllowed =
    card.variant !== "holo" || getRarityRank(card.rarity) >= getRarityRank("rare");

  const getVariantClass = () => {
    if (card.variant === "foil") return "cards-variant-foil";
    else if (card.variant === "holo" && holoAllowed) return "cards-variant-holo";
    else if (card.variant === "cursed") return "cards-variant-cursed";
    else return "";
  };

  const variantClass = getVariantClass();

  return (
    <renderParts.part1
      card={card}
      className={className}
      tilt={tilt}
      onPointerLeave={onPointerLeave}
      title={title}
      t={t}
      variantClass={variantClass}
      ditherPreset={ditherPreset}
      remoteImage={remoteImage}
      imageSrc={imageSrc}
      imageFit={imageFit}
    />
  );
}

export default memo(CardFace);

function renderPart1({
  card,
  className,
  tilt,
  onPointerLeave,
  title,
  t,
  variantClass,
  ditherPreset,
  remoteImage,
  imageSrc,
  imageFit,
}: {
  card: import("@/types/ui/collection").CardFaceItem;
  className: string | undefined;
  tilt: "full" | "restrained" | undefined;
  onPointerLeave: ((event: React.PointerEvent<HTMLElement>) => void) | undefined;
  title: string;
  t: ReturnType<typeof useI18n>["t"];
  variantClass: "" | "cards-variant-cursed" | "cards-variant-foil" | "cards-variant-holo";
  ditherPreset: import("@/types/graphics/dither").DitherPreset | undefined;
  remoteImage: string | null;
  imageSrc: string | null;
  imageFit: "contain" | "cover";
}) {
  return (
    <div
      className={cn("cards-window", getRarityClass(card.rarity), className)}
      data-card-face
      data-kind={card.kind}
      data-tilt={tilt}
      onPointerLeave={onPointerLeave}
    >
      <div className="cards-window-bar" title={title}>
        <span className="text-white">{title}</span>
        {card.isFavorite === true && (
          <div
            className="ml-auto flex shrink-0 items-center"
            title={t("collection.favorite")}
            data-testid="card-favorite"
          >
            <Heart className="size-2.5 fill-red-500 text-white" aria-hidden />
            <span className="sr-only">{t("collection.favorite")}</span>
          </div>
        )}
      </div>
      <div className={cn("cards-inner", variantClass)}>
        <div className="cards-art">
          {card.kind === "studio" ? (
            <StudioCollage title={title} collage={card.collage} ditherPreset={ditherPreset} />
          ) : Boolean(remoteImage) && imageSrc === null ? (
            <div
              className="bg-surface h-full w-full animate-pulse motion-reduce:animate-none"
              aria-hidden
            />
          ) : ditherPreset && ditherPreset.id !== "none" && imageSrc ? (
            <DitherCanvas
              src={imageSrc}
              ariaLabel={title}
              className="h-full w-full"
              imageFit={imageFit}
              capToDisplay
              displayScale={0.6}
              scale={ditherPreset.scale}
              {...ditherPreset.options}
            />
          ) : (
            <ImageComponent
              src={imageSrc ?? ""}
              alt={title}
              type={imageFit}
              className="h-full w-full"
            />
          )}
        </div>
        <div className="cards-meta">
          <span className="cards-kind">{t(getCardKindLabel(card.kind))}</span>
          <span
            className="cards-value"
            aria-label={`${t("collection.value")}: ${card.value}`}
            title={`${t("collection.value")}: ${card.value}`}
          >
            <img src="/money.png" alt="" className="chubrik-icon" onError={handleError} />
            <span className="cards-value-amount">{card.value}</span>
          </span>
        </div>
        <RarityBadge rarity={card.rarity} />
      </div>
      <span className="sr-only">{t(getCardRarityLabel(card.rarity))}</span>
    </div>
  );
}
