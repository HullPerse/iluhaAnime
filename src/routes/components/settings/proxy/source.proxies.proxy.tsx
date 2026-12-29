import { useCallback, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { getSourceDiagnosticProbe, SOURCE_INFOS } from "@/config/search/search.sources.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { useScraperStatuses } from "@/hooks/scraper.status.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { searchProxyUrl } from "@/lib/core/system/proxy.utils";
import { findScraperStatus } from "@/lib/search/scraper.status.utils";

import { ProxyField } from "@/routes/components/settings/proxy/proxy.field.settings";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";
import { SourceBreakerStatus } from "@/routes/components/settings/proxy/source.breaker.proxy";

export function SourceProxySettings() {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const visibleSources = useCell(settingsAtoms.visibleSources);
  const searchProxyUrls = useCell(settingsAtoms.searchProxyUrls);
  const webviewProxyEnabled = useCell(settingsAtoms.webviewProxyEnabled);
  const [runAllToken, setRunAllToken] = useState<number>(0);
  const { data: statuses, refetch: refetchStatuses } = useScraperStatuses();
  const sources = SOURCE_INFOS.filter((source) => visibleSources.includes(source.value));

  const setProxy = (source: string, next: string | null) => {
    const nextProxies = { ...searchProxyUrls };

    if (next === null) delete nextProxies[source];
    else nextProxies[source] = next;
    patchSettings({ searchProxyUrls: nextProxies });
  };

  const handleSetRunAllToken = useCallback<() => void>(
    () => setRunAllToken((token) => token + 1),
    [setRunAllToken],
  );
  const handlePatchSettings = useCallback<() => void>(
    () => patchSettings({ webviewProxyEnabled: !webviewProxyEnabled }),
    [webviewProxyEnabled],
  );

  return (
    <section className="ui-panel" data-find-section="proxy.sources">
      <div className="ui-titlebar group flex items-center justify-between gap-1">
        <span className="text-title-text font-bold">{t("settings.proxy.sources.title")}</span>
        <SectionResetButton sectionId="proxy.sources" />
      </div>
      <div className="flex flex-col gap-2 p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="windows95-text text-text text-xs font-bold">
            {t("settings.search.proxy.per.source")}
          </span>
          <Button
            className="h-6 px-2 text-xs"
            onClick={handleSetRunAllToken}
            disabled={sources.length === 0 || !isOnline}
          >
            {t("settings.search.proxy.test.all")}
          </Button>
        </div>
        {sources.length === 0 ? (
          <span className="text-hint text-xs">{t("settings.search.no.visible.sources")}</span>
        ) : (
          <div className="flex flex-col gap-2">
            {sources.map((source) => {
              const current = searchProxyUrls[source.value] ?? null;

              return (
                <div key={source.value} className="flex flex-col gap-1">
                  <ProxyField
                    label={source.label}
                    description={
                      source.value === "sukebei"
                        ? t("settings.search.proxy.sukebei.inherit")
                        : undefined
                    }
                    value={current}
                    onChange={(next) => setProxy(source.value, next)}
                    test={async () => {
                      const [result, error] = await attempt(
                        torrentApi.testSourceConnection(
                          source.value,
                          searchProxyUrl(searchProxyUrls, source.value) ?? "",
                        ),
                      );
                      await refetchStatuses();

                      if (error) throw error;

                      return result ?? "";
                    }}
                    testOkLabel={t("settings.search.proxy.test.ok")}
                    testFailLabel={t("settings.search.proxy.test.fail")}
                    testDisabled={!isOnline}
                    diagnosticProbe={getSourceDiagnosticProbe(source.value)}
                    runToken={runAllToken}
                  />
                  <SourceBreakerStatus status={findScraperStatus(statuses, source.value)} />
                </div>
              );
            })}
          </div>
        )}
        <label className="group windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
          <Checkbox checked={webviewProxyEnabled} onChange={handlePatchSettings} />
          <span className="text-xs font-bold">{t("settings.search.proxy.webview")}</span>
        </label>
      </div>
    </section>
  );
}
