import { settingsAtoms } from "@/store/settings.store";
import type { SettingsAtoms } from "@/types/store/settings";
import { normalizePlayerPath } from "@/lib/core/ui/visibility.utils";

export class PlayerVisService {
  private readonly atoms: SettingsAtoms;

  constructor(atoms: SettingsAtoms) {
    this.atoms = atoms;
  }

  hidePlayerFolder = (path: string): void => {
    const cell = this.atoms.hiddenPlayerFolders;
    const normalized = normalizePlayerPath(path);
    const paths = cell.get();
    const exists = paths.some((value) => normalizePlayerPath(value) === normalized);

    if (!exists) cell.set([...paths, path]);
  };

  unhidePlayerFolder = (path: string): void => {
    const cell = this.atoms.hiddenPlayerFolders;
    const normalized = normalizePlayerPath(path);
    cell.set(cell.get().filter((value) => normalizePlayerPath(value) !== normalized));
  };

  hidePlayerTorrent = (infoHash: string): void => {
    const cell = this.atoms.hiddenPlayerTorrents;

    if (!cell.get().includes(infoHash)) cell.set([...cell.get(), infoHash]);
  };

  unhidePlayerTorrent = (infoHash: string): void => {
    const cell = this.atoms.hiddenPlayerTorrents;
    cell.set(cell.get().filter((value) => value !== infoHash));
  };

  setPlayerFolderHeight(path: string, height: number | null): void {
    const key = normalizePlayerPath(path);

    if (!key) return;
    const cell = this.atoms.playerFolderHeights;
    const heights = { ...cell.get() };

    if (height === null) delete heights[key];
    else heights[key] = height;
    cell.set(heights);
  }

  setTorrHeight(infoHash: string, height: number | null): void {
    if (!infoHash) return;
    const cell = this.atoms.playerTorrentHeights;
    const heights = { ...cell.get() };

    if (height === null) delete heights[infoHash];
    else heights[infoHash] = height;
    cell.set(heights);
  }
}

export const playerVisibility = new PlayerVisService(settingsAtoms);
