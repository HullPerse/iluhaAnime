export interface SeekDeps {
  hasPrev: boolean;
  hasNext: boolean;
  onFilePrev: () => void;
  onFileNext: () => void;
}
