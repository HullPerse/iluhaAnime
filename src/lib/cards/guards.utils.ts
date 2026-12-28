import {
  CARD_KINDS,
  CARD_RARITIES,
  CARD_SORTS,
  CARD_VARIANTS,
  COLLECTION_SORTS,
} from "@/config/cards/labels.config";
import type { CardKind, CardRarity, CardVariant } from "@/types/api/cards";
import type { CardsCollectionSort, CardsSort } from "@/types/store/cards";

export function isCardKind(value: string): value is CardKind {
  return (CARD_KINDS as readonly string[]).includes(value);
}

export function isCardRarity(value: string): value is CardRarity {
  return (CARD_RARITIES as readonly string[]).includes(value);
}

export function isCardVariant(value: string): value is CardVariant {
  return (CARD_VARIANTS as readonly string[]).includes(value);
}

export function isCardsSort(value: string): value is CardsSort {
  return (CARD_SORTS as readonly string[]).includes(value);
}

export function isCardsCollectionSort(value: string): value is CardsCollectionSort {
  return (COLLECTION_SORTS as readonly string[]).includes(value);
}
