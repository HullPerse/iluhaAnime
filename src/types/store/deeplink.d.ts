import type { Cell } from "@/types/core/signal";
import type {
  AnimeDeepLink,
  AnilistAuthDeepLink,
  CardGiftDeepLink,
  GiftReceiptDeepLink,
  DeepLinkStore,
  NewsDeepLink,
  StreamDeepLink,
  TorrentDeepLink,
} from "@/types/core/deeplink";

export type DeepLinkActionKeys =
  | "openAnime"
  | "consume"
  | "openTorrent"
  | "consumeTorrent"
  | "openStream"
  | "consumeStream"
  | "openMagnet"
  | "consumeMagnet"
  | "openAuth"
  | "consumeAuth"
  | "openNews"
  | "consumeNews"
  | "openGift"
  | "consumeGift"
  | "openGiftReceipt"
  | "consumeGiftReceipt";

export type DeepLinkData = Omit<DeepLinkStore, DeepLinkActionKeys>;

export interface DeepLinkSignalStore {
  atoms: { [K in keyof DeepLinkData]: Cell<DeepLinkData[K]> };
  subscribeAll: (fn: () => void) => () => void;
  openAnime: (link: AnimeDeepLink) => void;
  consume: () => void;
  openTorrent: (link: TorrentDeepLink) => void;
  consumeTorrent: () => void;
  openStream: (link: StreamDeepLink) => void;
  consumeStream: () => void;
  openMagnet: (magnet: string) => void;
  consumeMagnet: () => void;
  openAuth: (link: AnilistAuthDeepLink) => void;
  consumeAuth: () => void;
  openNews: (link: NewsDeepLink) => void;
  consumeNews: () => void;
  openGift: (link: CardGiftDeepLink) => void;
  consumeGift: () => void;
  openGiftReceipt: (link: GiftReceiptDeepLink) => void;
  consumeGiftReceipt: () => void;
}
