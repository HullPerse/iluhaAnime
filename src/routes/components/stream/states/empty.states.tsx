import { Inbox } from "lucide-react";
import type { ReactNode } from "react";

import { useI18n } from "@/hooks/i18n.hook";

import { StatePanel } from "@/components/shared/state/panel.state";

const statePanelIcon = <Inbox className="text-hint size-8" aria-hidden />;

export function StreamEmpty({ message, action }: { message?: string; action?: ReactNode }) {
  const { t } = useI18n();

  return (
    <StatePanel icon={statePanelIcon} title={message ?? t("stream.noResults")} action={action} />
  );
}
