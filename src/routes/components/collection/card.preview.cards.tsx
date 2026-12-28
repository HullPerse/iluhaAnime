import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { useCardsImageProxy } from "@/hooks/cards/image.proxy.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { prefetchRemoteImages } from "@/hooks/remote.image.hook";
import type { CardGalleryImage, CollectionItem } from "@/types/api/cards";

import CardBack from "@/routes/components/collection/card.back.cards";
import CardFace from "@/routes/components/collection/card.face.cards";
import CardSpin from "@/routes/components/collection/card.spin.cards";

function CardPreview({
  card,
  images,
  preferredUrl,
  saving,
  saveFailed,
  onSaveImage,
}: {
  card: CollectionItem;
  images: CardGalleryImage[] | undefined;
  preferredUrl: string | null;
  saving: boolean;
  saveFailed: boolean;
  onSaveImage: (imageUrl: string) => void;
}) {
  const { t } = useI18n();
  const imageProxy = useCardsImageProxy();
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const galleryImages = useMemo<CardGalleryImage[]>(() => images ?? [], [images]);
  const savedImageUrl = preferredUrl ?? card.imageUrl;
  const slides = useMemo<CardGalleryImage[]>(() => {
    if (galleryImages.length === 0) return [];

    if (savedImageUrl && !galleryImages.some((image) => image.url === savedImageUrl)) {
      return [{ url: savedImageUrl, thumbUrl: savedImageUrl }, ...galleryImages];
    }

    return galleryImages;
  }, [galleryImages, savedImageUrl]);
  const savedIndex = Math.max(
    0,
    slides.findIndex((image) => image.url === savedImageUrl),
  );
  const activeIndex =
    slides.length === 0 ? 0 : Math.min(previewIndex ?? savedIndex, slides.length - 1);
  const currentImageUrl = slides[activeIndex]?.url ?? card.imageUrl;
  const previewCard =
    currentImageUrl === card.imageUrl ? card : { ...card, imageUrl: currentImageUrl };
  const artChanged = currentImageUrl != null && currentImageUrl !== savedImageUrl;
  const canCancel = artChanged && savedImageUrl !== null;
  const canSave = artChanged && galleryImages.some((image) => image.url === currentImageUrl);

  useEffect(() => {
    if (slides.length < 2) return;
    const neighbors = [
      slides[activeIndex]?.url,
      slides[activeIndex - 1]?.url,
      slides[activeIndex + 1]?.url,
    ].filter((url): url is string => url !== undefined);
    prefetchRemoteImages(neighbors, imageProxy).catch(() => undefined);
  }, [activeIndex, imageProxy, slides]);

  const handleSetPreviewIndex = useCallback<() => void>(
    () => setPreviewIndex(activeIndex - 1),
    [setPreviewIndex, activeIndex],
  );
  const handleClick = useCallback<() => void>(
    () => setPreviewIndex(activeIndex + 1),
    [setPreviewIndex, activeIndex],
  );
  const handleButtonClick = useCallback<() => void>(() => {
    if (!currentImageUrl) return;
    onSaveImage(currentImageUrl);
  }, [currentImageUrl, onSaveImage]);

  return (
    <>
      <CardSpin
        front={<CardFace card={previewCard} tilt="restrained" />}
        back={<CardBack rarity={card.rarity} />}
      />

      <div className="cards-detail-gallery-slot">
        {slides.length > 1 && (
          <div className="cards-detail-gallery">
            <Button
              size="icon"
              variant="outline"
              className="size-6"
              hint={t("collection.detail.gallery.prev")}
              disabled={activeIndex === 0}
              onClick={handleSetPreviewIndex}
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <span className="cards-detail-gallery-counter" aria-live="polite">
              {activeIndex + 1} / {slides.length}
            </span>
            <Button
              size="icon"
              variant="outline"
              className="size-6"
              hint={t("collection.detail.gallery.next")}
              disabled={activeIndex === slides.length - 1}
              onClick={handleClick}
            >
              <ChevronRight className="size-3.5" />
            </Button>
            <div className="cards-detail-gallery-actions">
              <Button
                size="icon"
                variant="outline"
                className="size-6"
                hint={t("collection.detail.gallery.apply")}
                disabled={!canSave || saving}
                onClick={handleButtonClick}
              >
                <Check className="size-3.5" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="size-6"
                hint={t("collection.detail.gallery.cancel")}
                disabled={!canCancel}
                onClick={() => setPreviewIndex(savedIndex)}
              >
                <X className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
      {saveFailed && (
        <span className="cards-detail-gallery-error">{t("collection.detail.gallery.error")}</span>
      )}
    </>
  );
}

export default CardPreview;
