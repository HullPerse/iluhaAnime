import { Ban } from "lucide-react";

import { useI18n } from "@/hooks/i18n.hook";

import { StatePanel } from "@/components/shared/state/panel.state";

const statePanelIcon = <Ban className="text-hint size-8" aria-hidden />;

export function StreamDisabled() {
  const { t } = useI18n();

  return (
    <StatePanel
      icon={statePanelIcon}
      title={t("app.stream")}
      description={t("stream.tabDisabled")}
    />
  );
}
