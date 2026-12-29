export function closeReaderView({
  closeOverlay,
  settings,
  closePreferences,
  leave,
  onClose,
}: {
  closeOverlay: () => boolean;
  settings: boolean;
  closePreferences: () => void;
  leave: (action: () => void) => void;
  onClose: () => void;
}) {
  if (closeOverlay()) return;

  if (settings) closePreferences();
  else leave(onClose);
}
