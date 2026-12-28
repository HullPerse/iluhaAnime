import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";

import { useI18n } from "@/hooks/i18n.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";

import { Win95PlayerButton } from "@/components/shared/video/controls/win95.player.button.video";

export function OpenInBrowserButton({ youtubeId }: { youtubeId: string }) {
  const { t } = useI18n();
  const onClick = () => {
    (async () => {
      const [, error] = await attempt(openUrl(`https://www.youtube.com/watch?v=${youtubeId}`));

      if (error) showError(t("common.error"), formatErrorDetail(error));
    })();
  };

  return (
    <Win95PlayerButton
      onClick={onClick}
      aria-label={t("player.video.open.browser")}
      title={t("player.video.open.browser")}
    >
      <ExternalLink className="size-3" />
    </Win95PlayerButton>
  );
}
