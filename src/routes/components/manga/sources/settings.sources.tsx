import { useCallback } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { ExternalLink } from "lucide-react";

import type { MangaSource } from "@/api/manga.api";
import { testMangaSourceProxy } from "@/api/manga.api";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { effectiveProxyUrl } from "@/lib/core/system/proxy.utils";
import { mangaSourceOrigin } from "@/lib/manga/source.page.utils";
import MangaLibDomains from "@/routes/components/manga/sources/domains.sources";
import { AsuraMyAccountPanel } from "@/routes/components/manga/sources/login.sources";
import { ProxyField } from "@/routes/components/settings/proxy/proxy.field.settings";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

function MangaSourceSettings({
  source,
  name,
  onClose,
}: {
  source: MangaSource;
  name: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const domain = useCell(settingsAtoms.mangaLibBrowserDomain);
  const globalProxy = useCell(settingsAtoms.mangaProxyUrl);
  const overrides = useCell(settingsAtoms.mangaSourceProxies);
  const nsfwBySource = useCell(settingsAtoms.mangaSourceNsfw);
  const showRxBySource = useCell(settingsAtoms.mangaSourceShowRx);
  const isOnline = useOnlineStatus();
  const proxy = overrides[source] || null;
  const showNsfw = nsfwBySource[source] === true;
  const showRx = showNsfw && showRxBySource[source] === true;

  const setNsfw = (enabled: boolean) => {
    const nextNsfw = { ...nsfwBySource, [source]: enabled };
    const nextShowRx = { ...showRxBySource };

    if (!enabled) nextShowRx[source] = false;
    patchSettings({
      mangaSourceNsfw: nextNsfw,
      mangaSourceShowRx: nextShowRx,
    });
  };

  const setShowRx = (enabled: boolean) => {
    patchSettings({ mangaSourceShowRx: { ...showRxBySource, [source]: enabled } });
  };

  const openWebsite = () => {
    openUrl(mangaSourceOrigin(source, domain)).catch((error: unknown) =>
      reportBackgroundError("manga.source-home", error),
    );
  };

  const setProxy = (next: string | null) => {
    const nextProxies = { ...overrides };

    if (next === null) delete nextProxies[source];
    else nextProxies[source] = next;
    patchSettings({ mangaSourceProxies: nextProxies });
  };

  const handletest = useCallback<() => Promise<string>>(
    () => testMangaSourceProxy(source, effectiveProxyUrl(proxy, globalProxy) ?? ""),
    [source, proxy, globalProxy],
  );

  return (
    <Modal
      header={t("manga.sources.settings", { source: name })}
      onClose={onClose}
      headerActions={
        <Button
          size="icon"
          className="size-5"
          hint={t("manga.sources.openWebsite")}
          onClick={openWebsite}
        >
          <ExternalLink className="size-2.5" aria-hidden />
        </Button>
      }
      className="w-md max-w-[94%]"
    >
      <div className="windows95-text grid gap-2">
        <ProxyField
          label={t("settings.manga.proxy.override", { source: name })}
          value={proxy}
          onChange={setProxy}
          placeholder={t("settings.manga.proxy.inherit")}
          stacked
          test={handletest}
          testDisabled={!isOnline}
        />
        <label className="windows95-text flex cursor-pointer items-center gap-1.5 select-none">
          <Checkbox aria-label={t("manga.sources.nsfw")} checked={showNsfw} onChange={setNsfw} />
          {t("manga.sources.nsfw")}
        </label>
        {source === "asurascansmy" && <AsuraMyAccountPanel />}
        {(source === "mangadex" || source === "asurascansmy") && (
          <label
            className={
              showNsfw
                ? "windows95-text flex cursor-pointer items-center gap-1.5 select-none"
                : "windows95-text flex cursor-default items-center gap-1.5 select-none"
            }
          >
            <Checkbox
              aria-label={t("manga.sources.rx")}
              checked={showRx}
              disabled={!showNsfw}
              onChange={setShowRx}
            />
            {t("manga.sources.rx")}
          </label>
        )}
        {source === "mangalib" && <MangaLibDomains />}
      </div>
    </Modal>
  );
}

export default MangaSourceSettings;
