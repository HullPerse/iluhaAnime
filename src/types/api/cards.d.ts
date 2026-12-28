import type { ApiTransport } from "@/types/core/transport";
import type { SortDirection } from "@/types/core/types";

export type CardKind = "anime" | "manga" | "character" | "staff" | "studio";
export type CardRarity = "junk" | "common" | "rare" | "epic" | "legendary";
export type CardVariant = "normal" | "foil" | "holo" | "cursed";

export type RarityBaseValues = Record<CardRarity, number>;

export type VariantMultipliers = Record<CardVariant, number>;

export type VariantWeights = Record<CardVariant, number>;

export interface PackSlot {
  kind: CardKind;
  count: number;
}

export interface PackChance {
  kind: CardKind;
  weight: number;
}

export interface ShopPackConfig {
  packKind: string;
  price: number;
  size: number;
  contents: PackSlot[];
  chances: PackChance[];
}

export interface CardsConfig {
  packSize: number;
  guaranteedRarePlus: boolean;
  baseValues: RarityBaseValues;
  variantMultipliers: VariantMultipliers;
  variantWeights: VariantWeights;
  shopPacks: ShopPackConfig[];
  kinds: CardKind[];
  rarities: CardRarity[];
  variants: CardVariant[];
}

export interface CardsBootstrap {
  config: CardsConfig;
  grantEnabled: boolean;
  wallet: number;
  unopenedPacks: number;
  starterGranted: boolean;
  starterPacks: number;
}

export type CardsSeenTab = "packs" | "album";

export interface CardsSeen {
  packsReadAt: number;
  albumReadAt: number;
}

export interface CardsShell {
  bootstrap: CardsBootstrap;
  stats: CardsStats;
  unread: CardsUnread;
  seen: CardsSeen;
}

export interface CardPackRow {
  id: string;
  source: string;
  packKind: string;
  mediaId: number | null;
  mediaKind: "anime" | "manga" | null;
  seed: number;
  size: number;
  createdAt: number;
  openedAt: number | null;
  contentsState: "pending" | "ready" | "failed";
  claimedAt: number | null;
  chosenSlot: number | null;
}

export interface PackPreparation {
  prepared: number;
  failed: number;
  repaired: number;
  unnotified: number;
}

export interface OpenedCard {
  kind: CardKind;
  entityId: number;
  title: string;
  imageUrl: string | null;
  collage: string[];
  rarity: CardRarity;
  variant: CardVariant;
  value: number;
  collectionAnimeId: number | null;
  collectionTitle: string | null;
  collectionCoverUrl: string | null;
}

export interface PackOpening {
  packId: string;
  cards: OpenedCard[];
  value: number;
  chosenSlot: number | null;
  preparing: boolean;
}

export interface GiftCard extends OpenedCard {
  copies: number;
  firstObtainedAt: number;
  lastObtainedAt: number;
}

export type CardGiftStack = Pick<
  GiftCard,
  "rarity" | "variant" | "copies" | "value" | "firstObtainedAt" | "lastObtainedAt"
>;

export interface CreatedGift {
  id: string;
  cards: GiftCard[];
}

export interface GiftItem {
  id: string;
  createdAt: number;
  claimedAt: number | null;
  cards: GiftCard[];
  totalCopies: number;
}

export interface GiftDeleteResult {
  returned: boolean;
}

export interface CreateGiftInput {
  kind: CardKind;
  entityId: number;
}

export interface CardGiftClaimInput {
  giftId: string;
  kind?: CardKind;
  entityId?: number;
  cards?: CardGiftStack[] | null;
  rarity?: CardRarity;
  variant?: CardVariant;
  value?: number | null;
}

export type CollectionItem = Omit<GiftCard, "collectionCoverUrl"> & {
  totalValue: number;
  isFavorite: boolean;
};

export interface CardGalleryImage {
  url: string;
  thumbUrl: string;
}

export interface CardGallery {
  images: CardGalleryImage[];
  preferredUrl: string | null;
}

export interface CollectionPage {
  items: CollectionItem[];
  total: number;
  page: number;
  pageSize: number;
}

export type CollectRarityCnts = Record<CardRarity, number>;

interface CollectionBase {
  animeId: number;
  kind: CardKind;
  title: string;
  coverUrl: string | null;
  owned: number;
  rarity: CollectRarityCnts;
}

export interface CollectionShelfItem extends CollectionBase {
  totalValue: number;
  lastObtainedAt: number;
  total: number | null;
}

export interface RosterCharacter {
  entityId: number;
  title: string;
  imageUrl: string | null;
  favourites: number;
  owned: boolean;
}

export interface AnimeCollectionPage extends CollectionBase {
  items: CollectionItem[];
  roster: RosterCharacter[];
  rosterTotal: number;
  rosterPage: number;
  rosterHasMore: boolean;
  rosterAvailable: boolean;
}

export interface CollectionRosterPage {
  page: number;
  total: number;
  hasMore: boolean;
  available: boolean;
  characters: RosterCharacter[];
}

export type CardPull = Pick<
  OpenedCard,
  "kind" | "entityId" | "title" | "imageUrl" | "rarity" | "variant" | "value"
> & { at: number };

export interface CardsUnread {
  packs: number;
  cards: number;
}

export interface CardsStats {
  totalCards: number;
  uniqueCards: number;
  duplicates: number;
  totalValue: number;
  legendaryCards: number;
  activeGifts: number;
  lastPulls: CardPull[];
}

export interface DustResult {
  remaining: number;
  amount: number;
  wallet: number;
}

export interface PurchaseResult {
  pack: CardPackRow;
  price: number;
  wallet: number;
}

export interface GrantResult {
  granted: boolean;
  packs: number;
}

export interface StarterStatus {
  connected: boolean;
  userId: number;
  completed: number;
  granted: boolean;
  packs: number;
}

export type CollectionShelfSort =
  | "recent"
  | "value"
  | "rarity"
  | "title"
  | "kind"
  | "completion"
  | "owned";

export interface CardsCollectionParams {
  kind?: CardKind | null;
  rarity?: CardRarity | null;
  variant?: CardVariant | null;
  sort?: CollectionShelfSort | "variant";
  sortDir?: SortDirection;
  query?: string | null;
  page?: number;
  pageSize?: number;
}

export interface DustCardInput extends CreateGiftInput {
  rarity: CardRarity;
  variant: CardVariant;
}

export interface CardsApiConfig {
  transport?: ApiTransport;
}
