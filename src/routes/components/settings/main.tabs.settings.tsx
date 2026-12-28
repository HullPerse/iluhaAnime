import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { useCell } from "@hullperse/hp_utils/react";
import { isKeyOf } from "@hullperse/hp_utils/is";
import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { Checkbox } from "@/components/ui/checkbox.component";
import { TAB_KEYS, orderMainTabs } from "@/config/settings/tabs.config";
import { useI18n } from "@/hooks/i18n.hook";
import MangaStatusRow from "@/routes/components/manga/status/row.status";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { TabId } from "@/types/ui/settings";

const handleChange: () => void = () => {};

function MainTabsSettings() {
  const { t } = useI18n();
  const order = useCell(settingsAtoms.mainTabOrder);
  const flags = {
    collection: useCell(settingsAtoms.collectionTabEnabled),
    anilist: useCell(settingsAtoms.anilistTabEnabled),
    stream: useCell(settingsAtoms.streamTabEnabled),
    manga: useCell(settingsAtoms.mangaTabEnabled),
    news: useCell(settingsAtoms.newsTabEnabled),
  };
  const rows = orderMainTabs(TAB_KEYS, order);
  const [dragged, setDragged] = useState<TabId | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const move = useCallback<(from: string | number, to: string | number) => void>(
    (from: string | number, to: string | number) => {
      const next = rows.map((row) => row.id);
      const start = next.indexOf(from as TabId);
      const end = next.indexOf(to as TabId);

      if (start === -1 || end === -1 || start === end) return;
      const [item] = next.splice(start, 1);

      if (!item) return;
      next.splice(end, 0, item);
      patchSettings({ mainTabOrder: next });
    },
    [rows],
  );

  const active = rows.find((row) => row.id === dragged);
  const activeFlag = active && isKeyOf(active.id, flags) ? active.id : null;

  const handleSetDragged = useCallback<({ active }: DragStartEvent) => void>(
    ({ active }) => setDragged(active.id as TabId),
    [setDragged],
  );
  const handleDragCancel = useCallback<() => void>(() => setDragged(null), [setDragged]);
  const handleDragEnd = useCallback<({ active, over }: DragEndEvent) => void>(
    ({ active, over }) => {
      setDragged(null);

      if (over) move(active.id, over.id);
    },
    [setDragged, move],
  );

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleSetDragged}
      onDragCancel={handleDragCancel}
      onDragEnd={handleDragEnd}
    >
      <ul className="flex w-fit flex-col gap-3 px-2 py-3 min-[560px]:ml-35">
        {rows.map((row) => {
          const flag = isKeyOf(row.id, flags) ? row.id : null;

          return (
            <MangaStatusRow
              key={row.id}
              id={row.id}
              dragLabel={t(row.key)}
              dragDisabled={false}
              editing={false}
              plain
            >
              <label className="windows95-text flex items-center gap-1.5 text-xs select-none">
                <Checkbox
                  aria-label={t(row.key)}
                  checked={flag ? flags[flag] : true}
                  disabled={!flag}
                  onChange={(value) => {
                    if (flag) patchSettings({ [`${flag}TabEnabled`]: value });
                  }}
                />
                {t(row.key)}
              </label>
            </MangaStatusRow>
          );
        })}
      </ul>
      {typeof document !== "undefined" &&
        createPortal(
          <DragOverlay dropAnimation={null} style={{ zIndex: "var(--z-overlay)" }}>
            {active && (
              <div
                aria-hidden
                className="bg-primary outline-text/30 pointer-events-none flex items-center gap-1 text-xs shadow-sm outline-1 outline-offset-2 outline-dotted"
              >
                <GripVertical className="text-hint size-4" />
                <span className="windows95-text flex items-center gap-1.5">
                  <Checkbox
                    checked={activeFlag ? flags[activeFlag] : true}
                    disabled={!activeFlag}
                    onChange={handleChange}
                  />
                  {t(active.key)}
                </span>
              </div>
            )}
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  );
}

export default MainTabsSettings;
