import { useI18n } from "@/hooks/i18n.hook";
import type { ListEntryDraft } from "@/types/anilist/list.entry";

function ControlHeader({
  listEntry,
  t,
}: {
  listEntry: ListEntryDraft | undefined;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <div className="bg-secondary windows95-font text-title-text flex flex-row px-1 py-0.5 text-xs font-bold">
      {listEntry ? t("anilist.controls.edit.list") : t("anilist.controls.add.to.list")}
    </div>
  );
}

export default ControlHeader;
