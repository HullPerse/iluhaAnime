import { useCallback } from "react";
import Section from "@/components/shared/section.component";
import { SpoilerBody } from "@/routes/components/search/default/details/spoiler.body.details";

export function DescriptionSpoiler({
  index,
  title,
  body,
  open,
  onToggle,
}: {
  index: number;
  title: string;
  body: string;
  open: boolean;
  onToggle: (index: number) => void;
}) {
  const handleToggle = useCallback<() => void>(() => onToggle(index), [onToggle, index]);

  return (
    <Section header={title || "..."} expanded={open} onExpand={handleToggle} className="bg-surface">
      <SpoilerBody body={body} />
    </Section>
  );
}
