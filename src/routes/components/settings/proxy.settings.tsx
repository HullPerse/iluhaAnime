import type { AniTitlePreference } from "@/types/anilist/anilist";
import { useCallback } from "react";
import { anilistApi } from "@/api/anilist.api";
import { newsApi } from "@/api/news.api";
import { tauriTransport } from "@/api/transport.api";
import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { PROXY_TEST_SLOW_MS } from "@/hooks/proxy.test.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

import MangaProxySettings from "@/routes/components/settings/proxy/manga.proxy";
import { ProxyField } from "@/routes/components/settings/proxy/proxy.field.settings";
import { SourceProxySettings } from "@/routes/components/settings/proxy/source.proxies.proxy";
import { StreamProxySettings } from "@/routes/components/settings/proxy/stream.proxies.proxy";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";

const handlePatchSettings: (next: string | null) => void = (next) =>
  patchSettings({ anilistProxyUrl: next });
const handleTestConnection: () => Promise<string> = () => anilistApi.testConnection();
const handleChange: (value: AniTitlePreference) => void = (value) =>
  patchSettings({ anilistTitleLanguage: value });
const handleCheckboxChange: (value: boolean) => void = (value) =>
  patchSettings({ anilistAdultContent: value });

function SettingsProxy() {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const anilistProxyUrl = useCell(settingsAtoms.anilistProxyUrl);
  const newsProxyUrl = useCell(settingsAtoms.newsProxyUrl);
  const cardsImageProxyUrl = useCell(settingsAtoms.cardsImageProxyUrl);
  const dailyProxyUrl = useCell(settingsAtoms.dailyProxyUrl);
  const dailyOpeningProxyUrl = useCell(settingsAtoms.dailyOpeningProxyUrl);
  const anilistTitleLanguage = useCell(settingsAtoms.anilistTitleLanguage);
  const anilistAdultContent = useCell(settingsAtoms.anilistAdultContent);

  const handletest = useCallback<() => Promise<string>>(
    () => newsApi.testConnection(newsProxyUrl),
    [newsProxyUrl],
  );
  const handleProxyFieldtest = useCallback<() => Promise<string>>(
    () => anilistApi.testConnection(cardsImageProxyUrl ?? anilistProxyUrl),
    [cardsImageProxyUrl, anilistProxyUrl],
  );
  const handleCall = useCallback<() => Promise<string>>(
    () =>
      tauriTransport.call<string>("daily_test_proxy", {
        mode: "op",
        proxyUrl: dailyOpeningProxyUrl ?? anilistProxyUrl,
      }),
    [dailyOpeningProxyUrl, anilistProxyUrl],
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-hint windows95-text px-1 text-xs">
        {t("settings.proxy.description", { seconds: PROXY_TEST_SLOW_MS / 1000 })}
      </p>

      <section className="ui-panel" data-find-section="proxy.anilist">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.anilist.proxy.title")}</span>
          <SectionResetButton sectionId="proxy.anilist" />
        </div>
        <div className="flex flex-col gap-2 p-2">
          <ProxyField
            label={t("settings.anilist.proxy.url")}
            value={anilistProxyUrl}
            onChange={handlePatchSettings}
            test={handleTestConnection}
            testOkLabel={t("settings.anilist.proxy.test.ok")}
            testFailLabel={t("settings.anilist.proxy.test.fail")}
            testDisabled={!isOnline}
            diagnosticProbe="anilist-graphql"
          />

          <div className="grid grid-cols-1 gap-x-3 gap-y-0.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text flex items-center text-xs font-bold">
              {t("settings.anilist.title.language")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <Select
                value={anilistTitleLanguage}
                onChange={handleChange}
                options={[
                  { value: "account", label: t("settings.anilist.title.account") },
                  { value: "romaji", label: t("settings.anilist.title.romaji") },
                  { value: "english", label: t("settings.anilist.title.english") },
                  { value: "native", label: t("settings.anilist.title.native") },
                ]}
                className="w-52"
              />
            </div>

            <span className="windows95-text text-destructive flex items-center text-xs font-bold">
              {t("settings.anilist.adult")}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <label className="group windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
                <Checkbox checked={anilistAdultContent} onChange={handleCheckboxChange} />
                <span>{t("settings.anilist.adult.description")}</span>
              </label>
            </div>
          </div>
        </div>
      </section>

      <MangaProxySettings />

      <section className="ui-panel" data-find-section="proxy.news">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.news.proxy.title")}</span>
          <SectionResetButton sectionId="proxy.news" />
        </div>
        <div className="flex flex-col gap-2 p-2">
          <ProxyField
            label={t("settings.news.proxy.url")}
            value={newsProxyUrl}
            onChange={(next) => patchSettings({ newsProxyUrl: next })}
            test={handletest}
            testOkLabel={t("settings.anilist.proxy.test.ok")}
            testFailLabel={t("settings.anilist.proxy.test.fail")}
            testDisabled={!isOnline}
            diagnosticProbe="news-shikimori"
          />
        </div>
      </section>

      <section className="ui-panel" data-find-section="proxy.collection">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.collection.proxy.title")}</span>
          <SectionResetButton sectionId="proxy.collection" />
        </div>
        <div className="flex flex-col gap-2 p-2">
          <ProxyField
            label={t("settings.collection.proxy.images")}
            value={cardsImageProxyUrl}
            onChange={(next) => patchSettings({ cardsImageProxyUrl: next })}
            test={handleProxyFieldtest}
            testOkLabel={t("settings.anilist.proxy.test.ok")}
            testFailLabel={t("settings.anilist.proxy.test.fail")}
            testDisabled={!isOnline}
            diagnosticProbe="images-anilist-cdn"
          />
          <ProxyField
            label={t("settings.collection.proxy.opening")}
            value={dailyOpeningProxyUrl}
            onChange={(next) => patchSettings({ dailyOpeningProxyUrl: next })}
            test={handleCall}
            testOkLabel={t("settings.anilist.proxy.test.ok")}
            testFailLabel={t("settings.anilist.proxy.test.fail")}
            testDisabled={!isOnline}
            diagnosticProbe="openings-graphql"
          />
          <ProxyField
            label={t("settings.collection.proxy.daily")}
            value={dailyProxyUrl}
            onChange={(next) => patchSettings({ dailyProxyUrl: next })}
            test={() =>
              tauriTransport.call<string>("daily_test_proxy", {
                mode: "frames",
                proxyUrl: dailyProxyUrl ?? anilistProxyUrl,
              })
            }
            testOkLabel={t("settings.anilist.proxy.test.ok")}
            testFailLabel={t("settings.anilist.proxy.test.fail")}
            testDisabled={!isOnline}
            diagnosticProbe="daily-shikimori-io"
          />
        </div>
      </section>

      <StreamProxySettings />
      <SourceProxySettings />
    </div>
  );
}

export default SettingsProxy;
