import type { CacheStats, SummaryStorage } from "@/types/ui/summary.settings";
import { Download, ScrollText } from "lucide-react";
import { AnimatedNumber } from "@/components/shared/animated.number.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { SummaryButton } from "@/routes/components/settings/summary/button.settings";
import { SummaryRow } from "@/routes/components/settings/summary/row.settings";
import { SummarySection } from "@/routes/components/settings/summary/section.settings";

const summaryButtonIcon = <Download className="size-3" aria-hidden />;
const iconValue = <ScrollText className="size-3" aria-hidden />;

function SummaryCache({
  t,
  data,
  handleClearImages,
  handleClearMangaCache,
  cacheValue,
  handleCollectRepro,
  collecting,
  handleJump,
}: {
  t: ReturnType<typeof useI18n>["t"];
  data: SummaryStorage | undefined;
  handleClearImages: () => void;
  handleClearMangaCache: () => void;
  cacheValue: (stats: CacheStats) => string;
  handleCollectRepro: () => void;
  collecting: boolean;
  handleJump: () => void;
}) {
  return (
    <>
      <SummarySection title={t("settings.summary.storage")}>
        <SummaryRow
          label={t("settings.summary.images")}
          value={
            data === undefined ? (
              "..."
            ) : (
              <>
                <AnimatedNumber value={data.images.count} format={String} /> -{" "}
                {formatBytes(data.images.bytes)}
              </>
            )
          }
          busy={data === undefined}
          actionLabel={t("settings.summary.images.clear")}
          onAction={handleClearImages}
        />
        <SummaryRow
          label={t("settings.summary.mangaCache")}
          value={
            data === undefined ? (
              "..."
            ) : (
              <>
                <AnimatedNumber value={data.mangaCache.count} format={String} /> -{" "}
                {formatBytes(data.mangaCache.bytes)}
              </>
            )
          }
          busy={data === undefined}
          actionLabel={t("settings.summary.mangaCache.clear")}
          onAction={handleClearMangaCache}
        />
        <SummaryRow
          label={t("settings.summary.anilistCache")}
          value={data === undefined ? "..." : cacheValue(data.anilistCache)}
          busy={data === undefined}
        />
        <SummaryRow
          label={t("settings.summary.videoCache")}
          value={data === undefined ? "..." : cacheValue(data.videoCache)}
          busy={data === undefined}
        />
      </SummarySection>

      <SummarySection title={t("settings.summary.help")}>
        <SummaryButton
          label={t("settings.summary.repro")}
          title={t("settings.summary.repro.hint")}
          icon={summaryButtonIcon}
          onClick={handleCollectRepro}
          busy={collecting}
        />
        <SummaryButton label={t("settings.changelog")} icon={iconValue} onClick={handleJump} />
      </SummarySection>
    </>
  );
}

export default SummaryCache;
