import { Users } from "lucide-react";

import Section from "@/components/shared/section.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function StudiosSection({
  studios,
  onStudio,
  onClose,
}: {
  studios: { id: number; name: string }[];
  onStudio?: (id: number, name: string) => void;
  onClose?: () => void;
}) {
  const { t } = useI18n();

  return (
    <Section header={t("anilist.details.studios")} className="bg-field flex flex-wrap gap-1">
      {studios.map((s) => (
        <Button
          key={s.id}
          onClick={() => {
            onStudio?.(s.id, s.name);
            onClose?.();
          }}
          className="bg-primary windows95-text flex flex-row gap-1 px-1 underline decoration-dotted"
          variant="ghost"
          hint={t("anilist.details.studio.search")}
          aria-label={`${t("anilist.details.studio.search")}: ${s.name}`}
        >
          <Users className="size-3" aria-hidden /> {s.name}
        </Button>
      ))}
    </Section>
  );
}
