import { useEffect, useState } from "react";
import { PackageOpen } from "lucide-react";

import { TabLoader } from "@/components/shared/loader/tab.loader";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { useCardsPacks } from "@/hooks/cards/queries.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { setCardsTab } from "@/store/cards.store";
import type { CardPackRow } from "@/types/api/cards";

import OpenCards from "@/routes/components/collection/open.cards";
import PacksRowCards from "@/routes/components/collection/packs.row.cards";

function PacksCards() {
  const { t } = useI18n();
  const packs = useCardsPacks();
  const [selected, setSelected] = useState<CardPackRow | null>(null);
  const latestSelected =
    selected === null ? null : ((packs.data ?? []).find((pack) => pack.id === selected.id) ?? null);
  useEffect(() => {
    const condition =
      latestSelected !== null && latestSelected.contentsState !== selected?.contentsState;

    if (condition) {
      setSelected(latestSelected);
    }
  }, [latestSelected, selected?.contentsState]);

  if (packs.isPending) return <TabLoader className="min-h-48 flex-1" />;

  if (packs.isError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6">
        <span className="windows95-text text-destructive text-center" role="alert">
          {t("collection.error")}
        </span>
        <Button onClick={() => ignore(packs.refetch())}>{t("collection.retry")}</Button>
      </div>
    );
  }

  const unopened = (packs.data ?? []).filter((pack) => pack.openedAt === null);

  return (
    <div className="min-h-0 flex-1 [scrollbar-gutter:stable] overflow-x-clip overflow-y-auto p-2">
      {unopened.length === 0 && (
        <EmptyState
          icon={PackageOpen}
          title={t("collection.packs.empty")}
          hint={t("collection.packs.emptyHint")}
          action={
            <Button onClick={() => setCardsTab("shop")}>{t("collection.packs.toShop")}</Button>
          }
          framed={false}
          className="min-h-56 p-6"
        />
      )}
      {unopened.length > 0 && (
        <div className="grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] items-stretch gap-2">
          {unopened.map((pack) => (
            <PacksRowCards key={pack.id} pack={pack} onOpen={setSelected} />
          ))}
        </div>
      )}
      {selected !== null && <OpenCards pack={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

export default PacksCards;
