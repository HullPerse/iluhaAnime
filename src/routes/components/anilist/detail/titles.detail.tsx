import { useCallback } from "react";
import { ChevronRight } from "lucide-react";

import Section from "@/components/shared/section.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function TitlesSection({
  anime,
  onSearchTorrents,
}: {
  anime: { title?: string | null; titles: string[] };
  onSearchTorrents: (query?: string) => void;
}) {
  const { t } = useI18n();

  const handleSearchTorrents = useCallback<() => void>(
    () => onSearchTorrents(anime.title ?? undefined),
    [onSearchTorrents, anime],
  );

  return (
    <Section header={t("anilist.details.all.titles")} className="bg-field flex flex-wrap gap-1">
      <Button
        onClick={handleSearchTorrents}
        className="windows95-text bg-primary hover:bg-surface -mx-0.5 flex flex-row gap-1 truncate px-1 text-left underline decoration-dotted"
        variant="ghost"
        hint={t("anilist.details.torrent.search")}
        aria-label={`${t("anilist.details.torrent.search")}: ${anime.title ?? ""}`}
      >
        <ChevronRight className="size-3" aria-hidden /> {anime.title}
      </Button>
      {anime.titles.map((title) => (
        <Button
          key={title}
          onClick={() => onSearchTorrents(title)}
          className="windows95-text bg-primary hover:bg-surface -mx-0.5 truncate px-1 text-left underline decoration-dotted"
          variant="ghost"
          hint={t("anilist.details.torrent.search")}
          aria-label={`${t("anilist.details.torrent.search")}: ${title}`}
        >
          <ChevronRight className="size-3" aria-hidden /> {title}
        </Button>
      ))}
    </Section>
  );
}
