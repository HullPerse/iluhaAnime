import type {
  CardGiftStack,
  CollectionItem,
  GiftItem,
  RosterCharacter,
} from "@/types/api/cards";

export type CardFaceItem = Pick<
  CollectionItem,
  "kind" | "entityId" | "title" | "imageUrl" | "collage" | "rarity" | "variant" | "value"
> & { isFavorite?: boolean };

export type CardTileItem = CardFaceItem &
  Partial<Pick<CollectionItem, "copies" | "totalValue" | "firstObtainedAt">>;

export interface GiftCardProps {
  gift: GiftItem;
  deleting: boolean;
  copyError: boolean;
  onDelete: () => void;
  onCopyError: (giftId: string | null) => void;
}

export type GiftStack = Pick<CardGiftStack, "rarity" | "variant" | "copies">;

export type CollectionSlot =
  | { kind: "owned"; card: CollectionItem }
  | { kind: "missing"; entityId: number };

export interface BinderPage<T> {
  slots: (T | null)[];
  page: number;
  pageCount: number;
  total: number;
  from: number;
  to: number;
}

export type ConfirmStep = 0 | 1 | 2;

export type PackOpeningPhase = "intro" | "reveal";

export interface CardDragState {
  pointerId: number;
  x: number;
  y: number;
  rotateX: number;
  rotateY: number;
}

export interface GiftPayload {
  readonly cards: CardGiftStack[];
  readonly preview?: import("@/types/core/deeplink").CardGiftPreview;
}
