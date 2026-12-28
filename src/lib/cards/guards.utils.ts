import {
  CARD_KINDS,
  CARD_RARITIES,
  CARD_SORTS,
  CARD_VARIANTS,
  COLLECTION_SORTS,
} from "@/config/cards/labels.config";
import { isOneOf } from "@hullperse/hp_utils/is";
import type { CardKind, CardRarity, CardVariant } from "@/types/api/cards";
import type { CardsCollectionSort, CardsSort } from "@/types/store/cards";

export function isCardKind(value: string): value is CardKind {
  return isOneOf(value, CARD_KINDS);
}

export function isCardRarity(value: string): value is CardRarity {
  return isOneOf(value, CARD_RARITIES);
}

export function isCardVariant(value: string): value is CardVariant {
  return isOneOf(value, CARD_VARIANTS);
}

export function isCardsSort(value: string): value is CardsSort {
  return isOneOf(value, CARD_SORTS);
}

export function isCardsCollectionSort(value: string): value is CardsCollectionSort {
  return isOneOf(value, COLLECTION_SORTS);
}
