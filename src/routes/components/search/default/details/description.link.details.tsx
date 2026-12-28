import { useCallback } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { Button } from "@/components/ui/button.component";

export function DescriptionLink({ text, href }: { text: string; href: string }) {
  const open = useCallback<() => Promise<void>>(async () => {
    const [, openError] = await attempt(openUrl(href));

    if (openError) reportBackgroundError("details.open-link", openError);
  }, [href]);

  const handleOpen = useCallback<() => Promise<void>>(() => open(), [open]);

  return (
    <Button
      variant="bare"
      size="none"
      className="text-highlight cursor-pointer text-xs underline hover:brightness-110"
      onClick={handleOpen}
      title={href}
    >
      {text}
    </Button>
  );
}
