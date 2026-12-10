import { Ban } from "lucide-react";

import { useI18n } from "@/hooks/i18n.hook";

import { StatePanel } from "@/components/shared/state/panel.state";

export function StreamDisabled() {
  const { t } = useI18n();

  return (
    <StatePanel
      icon={<Ban className="text-hint size-8" aria-hidden />}
      title={t("app.stream")}
      description={t("stream.tabDisabled")}
    />
  );
}
