import { WifiOff } from "lucide-react";

import { useI18n } from "@/hooks/i18n.hook";

import { StatePanel } from "@/components/shared/state/panel.state";

export function StreamOffline() {
  const { t } = useI18n();

  return (
    <StatePanel
      icon={<WifiOff className="text-hint size-8" aria-hidden />}
      title={t("stream.offline.title")}
      description={t("stream.offline.body")}
    />
  );
}
