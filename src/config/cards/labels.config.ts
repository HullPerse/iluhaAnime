import { isOneOf } from "@hullperse/hp_utils/is";
import { createMatch } from "@hullperse/hp_utils/match";
import type { TranslationKey } from "@/types/core/i18n";
import type { CardKind, CardRarity, CardVariant } from "@/types/api/cards";
import type { CardsCollectionSort, CardsSort, CardsTab } from "@/types/store/cards";

export const CARD_KINDS: readonly ["anime", "manga", "character", "staff", "studio"] = [
  "anime",
  "manga",
  "character",
  "staff",
  "studio",
];
export const CARD_RARITIES: readonly ["junk", "common", "rare", "epic", "legendary"] = [
  "junk",
  "common",
  "rare",
  "epic",
  "legendary",
];
export const CARD_VARIANTS: readonly ["normal", "foil", "holo", "cursed"] = [
  "normal",
  "foil",
  "holo",
  "cursed",
];
export const CARD_SORTS: readonly ["recent", "value", "rarity", "variant", "title", "kind"] = [
  "recent",
  "value",
  "rarity",
  "variant",
  "title",
  "kind",
];
export const COLLECTION_SORTS: readonly [
  "recent",
  "value",
  "rarity",
  "title",
  "kind",
  "completion",
  "owned",
] = ["recent", "value", "rarity", "title", "kind", "completion", "owned"];

export const getCardsTabLabel = createMatch<CardsTab>().exhaustive({
  packs: "collection.tabs.packs",
  album: "collection.tabs.album",
  shop: "collection.tabs.shop",
  gifts: "collection.tabs.gifts",
  game: "collection.tabs.game",
});

export const getCardKindLabel = createMatch<CardKind>().exhaustive({
  anime: "collection.kind.anime",
  manga: "collection.kind.manga",
  character: "collection.kind.character",
  staff: "collection.kind.staff",
  studio: "collection.kind.studio",
});

export const getCardRarityLabel = createMatch<CardRarity>().exhaustive({
  junk: "collection.rarity.junk",
  common: "collection.rarity.common",
  rare: "collection.rarity.rare",
  epic: "collection.rarity.epic",
  legendary: "collection.rarity.legendary",
});

export const getCardVariantLabel = createMatch<CardVariant>().exhaustive({
  normal: "collection.variant.normal",
  foil: "collection.variant.foil",
  holo: "collection.variant.holo",
  cursed: "collection.variant.cursed",
});

export const getCardsSortLabel = createMatch<CardsSort>().exhaustive({
  recent: "collection.sort.recent",
  value: "collection.sort.value",
  rarity: "collection.sort.rarity",
  variant: "collection.sort.variant",
  title: "collection.sort.title",
  kind: "collection.sort.kind",
});

export const getCollectionSortLabel = createMatch<CardsCollectionSort>().exhaustive({
  recent: "collection.sort.recent",
  value: "collection.sort.value",
  rarity: "collection.sort.rarity",
  title: "collection.sort.title",
  kind: "collection.sort.kind",
  completion: "collection.sort.completion",
  owned: "collection.sort.owned",
});

const cardSourceLabelKeys: Record<string, TranslationKey> = {
  test: "collection.source.test",
  purchase: "collection.source.purchase",
  starter: "collection.source.starter",
  status: "collection.source.completion",
  completion: "collection.source.completion",
  daily: "collection.source.daily",
  gift: "collection.source.gift",
};

export function cardSourceLabelKey(source: string): TranslationKey {
  return cardSourceLabelKeys[source] ?? "collection.source.other";
}

export const animeSourceLabelKeys: Record<string, TranslationKey> = {
  ORIGINAL: "anilist.filters.source.original",
  MANGA: "anilist.filters.source.manga",
  LIGHT_NOVEL: "anilist.filters.source.light.novel",
  NOVEL: "anilist.filters.source.novel",
  VISUAL_NOVEL: "anilist.filters.source.visual.novel",
  VIDEO_GAME: "anilist.filters.source.video.game",
  WEB_MANGA: "anilist.filters.source.web.manga",
  OTHER: "anilist.filters.source.other",
};

export function packLabelKey(packKind: string): TranslationKey {
  if (packKind === "default") return "collection.packs.default";

  if (packKind === "choice") return "collection.packs.choice";

  if (isOneOf(packKind, CARD_KINDS)) {
    return getCardKindLabel(packKind);
  }

  return "collection.packs.other";
}
