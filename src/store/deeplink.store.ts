import type { DeepLinkData, DeepLinkSignalStore } from "@/types/store/deeplink";
import { createSignalStore } from "@hullperse/hp_utils/signal";
import { buildSignalAtoms } from "@/lib/core/persistence/persisted.utils";

const DEFAULT_DEEPLINK_DATA: DeepLinkData = {
  target: null,
  torrentTarget: null,
  streamTarget: null,
  magnetTarget: null,
  authTarget: null,
  newsTarget: null,
  giftTarget: null,
  giftReceiptTarget: null,
};

function creatDeepLinkSigStore(): DeepLinkSignalStore {
  const store = createSignalStore();
  const atoms = buildSignalAtoms(store, DEFAULT_DEEPLINK_DATA);

  return {
    atoms,
    subscribeAll: (fn) => store.subscribeAll(fn),
    openAnime: (link) => atoms.target.set(link),
    consume: () => atoms.target.set(null),
    openTorrent: (link) => atoms.torrentTarget.set(link),
    consumeTorrent: () => atoms.torrentTarget.set(null),
    openStream: (link) => atoms.streamTarget.set(link),
    consumeStream: () => atoms.streamTarget.set(null),
    openMagnet: (magnet) => atoms.magnetTarget.set(magnet),
    consumeMagnet: () => atoms.magnetTarget.set(null),
    openAuth: (link) => atoms.authTarget.set(link),
    consumeAuth: () => atoms.authTarget.set(null),
    openNews: (link) => atoms.newsTarget.set(link),
    consumeNews: () => atoms.newsTarget.set(null),
    openGift: (link) => atoms.giftTarget.set(link),
    consumeGift: () => atoms.giftTarget.set(null),
    openGiftReceipt: (link) => atoms.giftReceiptTarget.set(link),
    consumeGiftReceipt: () => atoms.giftReceiptTarget.set(null),
  };
}

const deeplinks = creatDeepLinkSigStore();

export const deeplinkAtoms = deeplinks.atoms;
export function subscribeDeepLink(listener: () => void): () => void {
  return deeplinks.subscribeAll(listener);
}

export const openAnimeDeepLink = deeplinks.openAnime;
export const consumeDeepLink = deeplinks.consume;
export const openTorrentDeepLink = deeplinks.openTorrent;
export const consumeTorrDeepLink = deeplinks.consumeTorrent;
export const openStreamDeepLink = deeplinks.openStream;
export const consumeStreamDeepLink = deeplinks.consumeStream;
export const openMagnetDeepLink = deeplinks.openMagnet;
export const consumeMagnetDeepLink = deeplinks.consumeMagnet;
export const openAuthDeepLink = deeplinks.openAuth;
export const consumeAuthDeepLink = deeplinks.consumeAuth;
export const openNewsDeepLink = deeplinks.openNews;
export const consumeNewsDeepLink = deeplinks.consumeNews;
export const openGiftDeepLink = deeplinks.openGift;
export const consumeGiftDeepLink = deeplinks.consumeGift;
export const openGiftLink = deeplinks.openGiftReceipt;
export const consumeGiftLink = deeplinks.consumeGiftReceipt;
