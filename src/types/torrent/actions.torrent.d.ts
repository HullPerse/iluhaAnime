export type ActionsPartProps = {
  fullPath: string | undefined;
  upscaledExtra: { name: string; size: number; fullPath: string } | undefined;
  onDeleteExtraFile: ((file: { fullPath: string; name: string }) => void) | undefined;
  t: ReturnType<typeof import("@/hooks/i18n.hook").useI18n>["t"];
  busy: boolean;
  queueMap: Map<string, string>;
  onUpscaleDone: (() => void) | undefined;
  file: import("@/types/torrent/torrent").TorrentTreeFile;
  onPlay: ((path: string, name: string) => void) | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  builtinTitle: string;
  externalTitle: string;
  onSearch: (() => void) | undefined;
  searchTitle: string;
  searchDisabled: boolean;
  path: string | undefined;
};
