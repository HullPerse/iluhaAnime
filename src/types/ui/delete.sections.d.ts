export interface DeleteDialogProps {
  open: boolean;
  message: string;
  note?: string;
  keepLabel?: string;
  onWithFiles: () => void;
  onKeepFiles: () => void;
  onClose: () => void;
}
