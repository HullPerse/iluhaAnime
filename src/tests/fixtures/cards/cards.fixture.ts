import type {
  CardPackRow,
  CollectionItem,
  GiftCard,
  OpenedCard,
  PackOpening,
} from "@/types/api/cards";

export function makePack(overrides: Partial<CardPackRow> = {}): CardPackRow {
  return {
    id: "pack-1",
    source: "test",
    packKind: "default",
    mediaId: null,
    mediaKind: null,
    seed: 7,
    size: 7,
    createdAt: 1_760_000_000,
    openedAt: null,
    contentsState: "ready",
    claimedAt: null,
    chosenSlot: null,
    ...overrides,
  };
}

export function makeOpenedCards(count = 7): OpenedCard[] {
  const kinds = ["character", "anime", "staff", "studio"] satisfies readonly OpenedCard["kind"][];

  return Array.from({ length: count }, (_, index) => ({
    kind: kinds[index % kinds.length] ?? "character",
    entityId: 100 + index,
    title: `Card ${index + 1}`,
    imageUrl: null,
    collage: [],
    rarity: index === 0 ? "rare" : "common",
    variant: index === 1 ? "foil" : "normal",
    value: 2 + index,
    collectionAnimeId: index % 4 === 0 ? 16498 : null,
    collectionTitle: index % 4 === 0 ? "Shingeki no Kyojin" : null,
    collectionCoverUrl: null,
  }));
}

export function makeGiftCards(count = 1): GiftCard[] {
  return makeOpenedCards(count).map((card, index) => ({
    ...card,
    copies: index === 0 ? 2 : 1,
    firstObtainedAt: 1_760_000_000,
    lastObtainedAt: 1_760_000_100,
  }));
}

export function makeOpening(cards = makeOpenedCards()): PackOpening {
  return {
    packId: "pack-1",
    cards,
    value: cards.reduce((sum, card) => sum + card.value, 0),
    chosenSlot: null,
    preparing: false,
  };
}

export function makeCollectionItem(overrides: Partial<CollectionItem> = {}): CollectionItem {
  return {
    kind: "character",
    entityId: 45627,
    title: "Levi",
    imageUrl: null,
    collage: [],
    rarity: "rare",
    variant: "foil",
    copies: 2,
    value: 8,
    totalValue: 16,
    firstObtainedAt: 1_760_000_000,
    lastObtainedAt: 1_760_000_100,
    collectionAnimeId: 16498,
    collectionTitle: "Shingeki no Kyojin",
    isFavorite: false,
    ...overrides,
  };
}
