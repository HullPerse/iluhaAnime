export interface DescRenderCtx {
  openImageLabel: string;
  openSpoilers: ReadonlySet<number>;
  handleToggleSpoiler: (index: number) => void;
  onZoom: (url: string) => void;
}
