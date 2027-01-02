import { useCell } from "@hullperse/hp_utils/react";
import { Plus } from "lucide-react";
import { useMemo } from "react";

import { UNASSIGNED_STATUS } from "@/api/manga.api";
import type { LibraryCopy, MangaStatus } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { mangaStatusColor } from "@/lib/manga/status.color.utils";
import AniListListsRow from "@/routes/components/anilist/lists.anilist";
import { mangaLibraryStatus } from "@/store/manga.store";
import { settingsAtoms } from "@/store/settings.store";

const handleSet: (next: string) => void = (next) => mangaLibraryStatus.set(next);

export function LibraryStatusRow({
  active,
  statuses,
  items,
  onCreate,
}: {
  active: string;
  onCreate: () => void;
  statuses: readonly MangaStatus[];
  items: readonly LibraryCopy[];
}) {
  const { t } = useI18n();
  const hidden = useCell(settingsAtoms.mangaHiddenStatuses);
  const hiddenStatuses = useMemo<Set<string>>(() => new Set(hidden), [hidden]);
  const counts = useMemo<Map<string, number>>(() => {
    const map = new Map<string, number>();

    for (const item of items) {
      map.set(item.status, (map.get(item.status) ?? 0) + 1);
    }

    return map;
  }, [items]);
  const tabs = useMemo<{ id: string; label: string; color?: string | null }[]>(
    () => [
      { id: "", label: `${t("manga.library.all")} (${items.length})` },
      ...statuses
        .filter(({ id }) => id !== UNASSIGNED_STATUS && !hiddenStatuses.has(id))
        .map(({ id, label, color }) => ({
          id,
          label: `${label} (${counts.get(id) ?? 0})`,
          color: mangaStatusColor(color),
        })),
    ],
    [counts, hiddenStatuses, items.length, statuses, t],
  );

  return (
    <AniListListsRow
      label={t("manga.library.status")}
      leadingAction={
        <Button
          size="icon"
          className="size-6 shrink-0"
          aria-haspopup="dialog"
          hint={t("manga.library.newStatus")}
          onClick={onCreate}
        >
          <Plus className="size-4" />
        </Button>
      }
      activeTab={active}
      onChange={handleSet}
      tabs={tabs}
    />
  );
}
