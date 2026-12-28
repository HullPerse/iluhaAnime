import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { rustCommands } from "./check-commands";

const OUTPUT = join("src", "types", "core", "ipc.generated.ts");
const CHECK_ONLY = process.argv.includes("--check");
const commands = rustCommands(await readFile(join("src-tauri", "src", "lib.rs"), "utf-8"));
const commandUnion = commands.map((name) => `  | "${name}"`).join("\n");

const body = `import type {
  AnimeCollectionPage,
  CardGallery,
  CardGiftClaimInput,
  CardPackRow,
  CardsBootstrap,
  CardsSeen,
  CardsShell,
  CardsStats,
  CardsUnread,
  CollectionItem,
  CollectionPage,
  CollectionRosterPage,
  CollectionShelfItem,
  CollectionShelfSort,
  CreateGiftInput,
  CreatedGift,
  DustCardInput,
  DustResult,
  GiftCard,
  GiftDeleteResult,
  GiftItem,
  GrantResult,
  PackOpening,
  PackPreparation,
  PurchaseResult,
  StarterStatus,
} from "@/types/api/cards";
import type {
  DailyBootstrap,
  DailyChronologyView,
  DailyFramesView,
  DailyGuessView,
  DailyHistoryItem,
  DailyMode,
  DailyOpGuessView,
  DailyOpView,
  DailySearchEntry,
} from "@/types/api/daily";

export type RegisteredCommandName =
${commandUnion};

interface CardsGalleryArgs {
  kind: CollectionItem["kind"];
  entityId: number;
  proxyUrl?: string | null;
}

interface CardsSetPreferredImageArgs {
  kind: CollectionItem["kind"];
  entityId: number;
  imageUrl?: string | null;
}

interface CardsCardArgs {
  kind: CollectionItem["kind"];
  entityId: number;
}

interface CardsSetCardFavoriteArgs extends CardsCardArgs {
  favorite: boolean;
}

interface CardsSetCardVariantArgs extends CardsCardArgs {
  variant: CollectionItem["variant"];
}

interface CardsCollectionArgs {
  kind: CollectionItem["kind"] | null;
  rarity: CollectionItem["rarity"] | null;
  variant: CollectionItem["variant"] | null;
  sort: CollectionShelfSort | "variant" | null;
  sortDir: "asc" | "desc" | null;
  query: string | null;
  page: number;
  pageSize: number;
  proxyUrl?: string | null;
}

interface CardsProxyArgs {
  proxyUrl?: string | null;
}

interface CardsOpenPackArgs extends CardsProxyArgs {
  packId: string;
}

interface CardsClaimPackCardArgs {
  packId: string;
  slot: number;
}

interface CardsCollectionsArgs extends CardsProxyArgs {
  sort: CollectionShelfSort;
  sortDir: "asc" | "desc";
}

interface CardsAnimeCollectionArgs extends CardsProxyArgs {
  animeId: number;
  kind: "anime" | "manga";
}

interface CardsCollectionRosterArgs extends CardsProxyArgs {
  mediaId: number;
  kind: "anime" | "manga";
  page: number;
}

interface CardsUnreadArgs {
  packsSince: number;
  cardsSince: number;
}

interface CardsMarkSeenArgs {
  tab: "packs" | "album";
  at?: number;
}

interface CardsBuyPackArgs extends CardsProxyArgs {
  packKind: string;
}

interface CardsGrantStarterArgs extends CardsProxyArgs {
  userId: number;
}

interface CardsGiftArgs {
  giftId: string;
}

export interface CardsClient {
  cardsBootstrap(): Promise<CardsBootstrap>;
  cardsShell(): Promise<CardsShell>;
  cardsMarkSeen(args: CardsMarkSeenArgs): Promise<CardsSeen>;
  cardsPacks(): Promise<CardPackRow[]>;
  cardsPreparePacks(args: CardsProxyArgs & { retryFailed?: boolean }): Promise<PackPreparation>;
  cardsAckPreparedPacks(): Promise<number>;
  cardsOpenPack(args: CardsOpenPackArgs): Promise<PackOpening>;
  cardsClaimPackCard(args: CardsClaimPackCardArgs): Promise<PackOpening>;
  cardsCollection(args: CardsCollectionArgs): Promise<CollectionPage>;
  cardsResetCollection(): Promise<number>;
  cardsCollections(args: CardsCollectionsArgs): Promise<CollectionShelfItem[]>;
  cardsCardVariants(args: CardsCardArgs): Promise<CollectionItem[]>;
  cardsGallery(args: CardsGalleryArgs): Promise<CardGallery>;
  cardsSetPreferredImage(args: CardsSetPreferredImageArgs): Promise<number>;
  cardsSetCardVariant(args: CardsSetCardVariantArgs): Promise<number>;
  cardsCardFavorite(args: CardsCardArgs): Promise<boolean>;
  cardsSetCardFavorite(args: CardsSetCardFavoriteArgs): Promise<boolean>;
  cardsAnimeCollection(args: CardsAnimeCollectionArgs): Promise<AnimeCollectionPage>;
  cardsCollectionRoster(args: CardsCollectionRosterArgs): Promise<CollectionRosterPage>;
  cardsUnread(args: CardsUnreadArgs): Promise<CardsUnread>;
  cardsStats(): Promise<CardsStats>;
  cardsDust(args: DustCardInput): Promise<DustResult>;
  cardsBuyPack(args: CardsBuyPackArgs): Promise<PurchaseResult>;
  cardsStarterStatus(args: CardsProxyArgs): Promise<StarterStatus>;
  cardsGrantStarter(args: CardsGrantStarterArgs): Promise<GrantResult>;
  cardsCreateGift(args: CreateGiftInput): Promise<CreatedGift>;
  cardsClaimGift(args: CardGiftClaimInput): Promise<GiftCard[]>;
  cardsGifts(): Promise<GiftItem[]>;
  cardsMarkGiftClaimed(args: CardsGiftArgs): Promise<GiftItem>;
  cardsDeleteGift(args: CardsGiftArgs): Promise<GiftDeleteResult>;
}

interface DailyPrepareArgs {
  day: string;
  mode: DailyMode;
  proxyUrl?: string | null;
}

interface DailyDayArgs {
  day: string;
}

interface DailyClipArgs {
  day: string;
  mediaId: number;
  proxyUrl?: string | null;
}

interface DailyGuessArgs extends DailyPrepareArgs {
  mediaId: number;
}

interface DailySkipArgs extends DailyPrepareArgs {}

interface DailyHistoryArgs {
  day: string;
  mode: string;
  limit: number;
}

export interface DailyClient {
  bootstrap(args: DailyDayArgs): Promise<DailyBootstrap>;
  chronology(args: DailyDayArgs & { slots: (number | null)[] | null; submit: boolean }): Promise<DailyChronologyView>;
  chronologyCovers(args: { ids: number[]; proxyUrl: string | null }): Promise<Record<string, string>>;
  searchIndex(): Promise<DailySearchEntry[]>;
  prepare(args: DailyPrepareArgs): Promise<DailyFramesView>;
  revealFrames(args: DailyDayArgs & CardsProxyArgs): Promise<DailyFramesView>;
  prepareOp(args: DailyDayArgs & CardsProxyArgs): Promise<DailyOpView>;
  prepareAudio(args: DailyDayArgs & CardsProxyArgs): Promise<DailyOpView>;
  guessAudio(args: DailyClipArgs): Promise<DailyOpGuessView>;
  skipAudio(args: DailyDayArgs): Promise<DailyOpGuessView>;
  guessOp(args: DailyClipArgs): Promise<DailyOpGuessView>;
  skipOp(args: DailyDayArgs): Promise<DailyOpGuessView>;
  guess(args: DailyGuessArgs): Promise<DailyGuessView>;
  skip(args: DailySkipArgs): Promise<DailyGuessView>;
  history(args: DailyHistoryArgs): Promise<DailyHistoryItem[]>;
  reset(): Promise<void>;
}

const proxy = (proxyUrl: string | null | undefined): Record<string, string> =>
  proxyUrl ? { proxyUrl } : {};

export function createCardsClient(
  call: <T>(command: RegisteredCommandName, args?: Record<string, unknown>) => Promise<T>
): CardsClient {
  return {
    cardsBootstrap: () => call<CardsBootstrap>("cards_bootstrap"),
    cardsShell: () => call<CardsShell>("cards_shell"),
    cardsMarkSeen: (args) =>
      call<CardsSeen>(
        "cards_mark_seen",
        args.at === undefined ? { tab: args.tab } : { tab: args.tab, at: args.at }
      ),
    cardsPacks: () => call<CardPackRow[]>("cards_packs"),
    cardsPreparePacks: (args) =>
      call<PackPreparation>("cards_prepare_packs", { ...proxy(args.proxyUrl), retryFailed: args.retryFailed ?? false }),
    cardsAckPreparedPacks: () => call<number>("cards_ack_prepared_packs"),
    cardsOpenPack: (args) =>
      call<PackOpening>("cards_open_pack", {
        packId: args.packId,
        ...proxy(args.proxyUrl),
      }),
    cardsClaimPackCard: (args) =>
      call<PackOpening>("cards_claim_pack_card", {
        packId: args.packId,
        slot: args.slot,
      }),
    cardsCollection: (args) =>
      call<CollectionPage>("cards_collection", {
        kind: args.kind,
        rarity: args.rarity,
        variant: args.variant,
        sort: args.sort,
        sortDir: args.sortDir,
        query: args.query,
        page: args.page,
        pageSize: args.pageSize,
        ...proxy(args.proxyUrl),
      }),
    cardsResetCollection: () => call<number>("cards_reset_collection"),
    cardsCollections: (args) =>
      call<CollectionShelfItem[]>("cards_collections", {
        sort: args.sort,
        sortDir: args.sortDir,
        ...proxy(args.proxyUrl),
      }),
    cardsCardVariants: (args) =>
      call<CollectionItem[]>("cards_card_variants", {
        kind: args.kind,
        entityId: args.entityId,
      }),
    cardsGallery: (args) =>
      call<CardGallery>("cards_gallery", {
        kind: args.kind,
        entityId: args.entityId,
        ...proxy(args.proxyUrl),
      }),
    cardsSetPreferredImage: (args) =>
      call<number>("cards_set_preferred_image", {
        kind: args.kind,
        entityId: args.entityId,
        imageUrl: args.imageUrl ?? null,
      }),
    cardsSetCardVariant: (args) =>
      call<number>("cards_set_card_variant", {
        kind: args.kind,
        entityId: args.entityId,
        variant: args.variant,
      }),
    cardsCardFavorite: (args) =>
      call<boolean>("cards_card_favorite", {
        kind: args.kind,
        entityId: args.entityId,
      }),
    cardsSetCardFavorite: (args) =>
      call<boolean>("cards_set_card_favorite", {
        kind: args.kind,
        entityId: args.entityId,
        favorite: args.favorite,
      }),
    cardsAnimeCollection: (args) =>
      call<AnimeCollectionPage>("cards_anime_collection", {
        animeId: args.animeId,
        kind: args.kind,
        ...proxy(args.proxyUrl),
      }),
    cardsCollectionRoster: (args) =>
      call<CollectionRosterPage>("cards_collection_roster", {
        mediaId: args.mediaId,
        kind: args.kind,
        page: args.page,
        ...proxy(args.proxyUrl),
      }),
    cardsUnread: (args) =>
      call<CardsUnread>("cards_unread", {
        packsSince: args.packsSince,
        cardsSince: args.cardsSince,
      }),
    cardsStats: () => call<CardsStats>("cards_stats"),
    cardsDust: (args) =>
      call<DustResult>("cards_dust", {
        kind: args.kind,
        entityId: args.entityId,
        rarity: args.rarity,
        variant: args.variant,
      }),
    cardsBuyPack: (args) =>
      call<PurchaseResult>("cards_buy_pack", { packKind: args.packKind, ...proxy(args.proxyUrl) }),
    cardsStarterStatus: (args) =>
      call<StarterStatus>("cards_starter_status", proxy(args.proxyUrl)),
    cardsGrantStarter: (args) =>
      call<GrantResult>("cards_grant_starter", {
        userId: args.userId,
        ...proxy(args.proxyUrl),
      }),
    cardsCreateGift: (args) =>
      call<CreatedGift>("cards_create_gift", {
        kind: args.kind,
        entityId: args.entityId,
      }),
    cardsClaimGift: (args) => {
      const payload =
        args.cards && args.cards.length > 0
          ? {
              giftId: args.giftId,
              kind: args.kind,
              entityId: args.entityId,
              cards: args.cards,
            }
          : {
              giftId: args.giftId,
              kind: args.kind,
              entityId: args.entityId,
              rarity: args.rarity,
              variant: args.variant,
              value: args.value,
            };

      return call<GiftCard[]>("cards_claim_gift", payload);
    },
    cardsGifts: () => call<GiftItem[]>("cards_gifts"),
    cardsMarkGiftClaimed: (args) =>
      call<GiftItem>("cards_mark_gift_claimed", { giftId: args.giftId }),
    cardsDeleteGift: (args) =>
      call<GiftDeleteResult>("cards_delete_gift", { giftId: args.giftId }),
  };
}

export function createDailyClient(
  call: <T>(command: RegisteredCommandName, args?: Record<string, unknown>) => Promise<T>
): DailyClient {
  return {
    bootstrap: (args) => call<DailyBootstrap>("daily_game_bootstrap", { day: args.day }),
    chronology: (args) => call<DailyChronologyView>("daily_chronology_play", { ...args }),
    chronologyCovers: (args) =>
      call<Record<string, string>>("daily_chronology_covers", { ...args }),
    searchIndex: () => call<DailySearchEntry[]>("daily_game_search_index"),
    prepare: (args) =>
      call<DailyFramesView>("daily_game_prepare", {
        day: args.day,
        mode: args.mode,
        ...proxy(args.proxyUrl),
      }),
    revealFrames: (args) =>
      call<DailyFramesView>("daily_game_reveal_frames", {
        day: args.day,
        ...proxy(args.proxyUrl),
      }),
    prepareOp: (args) =>
      call<DailyOpView>("daily_game_prepare_op", {
        day: args.day,
        ...proxy(args.proxyUrl),
      }),
    prepareAudio: (args) =>
      call<DailyOpView>("daily_game_prepare_audio", {
        day: args.day,
        ...proxy(args.proxyUrl),
      }),
    guessAudio: (args) =>
      call<DailyOpGuessView>("daily_game_guess_audio", {
        day: args.day,
        mediaId: args.mediaId,
        ...proxy(args.proxyUrl),
      }),
    skipAudio: (args) => call<DailyOpGuessView>("daily_game_skip_audio", { day: args.day }),
    guessOp: (args) =>
      call<DailyOpGuessView>("daily_game_guess_op", {
        day: args.day,
        mediaId: args.mediaId,
        ...proxy(args.proxyUrl),
      }),
    skipOp: (args) => call<DailyOpGuessView>("daily_game_skip_op", { day: args.day }),
    guess: (args) =>
      call<DailyGuessView>("daily_game_guess", {
        day: args.day,
        mode: args.mode,
        mediaId: args.mediaId,
        ...proxy(args.proxyUrl),
      }),
    skip: (args) =>
      call<DailyGuessView>("daily_game_skip", {
        day: args.day,
        mode: args.mode,
        ...proxy(args.proxyUrl),
      }),
    history: (args) =>
      call<DailyHistoryItem[]>("daily_game_history", {
        day: args.day,
        mode: args.mode,
        limit: args.limit,
      }),
    reset: () => call<void>("daily_game_reset"),
  };
}
`;

if (CHECK_ONLY) {
  const existing = await readFile(OUTPUT, "utf-8").catch(() => null);

  if (existing !== body) {
    console.error(`[ipc] ${OUTPUT} is stale; run bun run codegen:ipc`);
    process.exit(1);
  }

  process.stdout.write(`[ipc] ${OUTPUT} is up to date\\n`);
} else {
  await mkdir(dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, body);
  process.stdout.write(`[ipc] wrote ${OUTPUT}\\n`);
}
