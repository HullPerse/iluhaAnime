import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useEffect, useState, type ReactNode } from "react";

import { resolveFatalVariant } from "@/config/settings/screens.config";
import { resolveFatalTexts } from "@/lib/core/fatal/fatal.texts.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { createDispatch } from "@hullperse/hp_utils/match";
import { useHotkeys } from "@/hooks/hotkeys.hook";

import { GenericBsod } from "@/components/shared/fatal/generic.fatal";
import { RetroismBsod } from "@/components/shared/fatal/retroism.fatal";
import { formatFatalCopy } from "@/lib/core/fatal/fatal.copy.utils";
import { TerminalBsod } from "@/components/shared/fatal/terminal.fatal";
import { Win7Bsod } from "@/components/shared/fatal/win7.fatal";
import { Win95Bsod } from "@/components/shared/fatal/win95.fatal";
import { XpBsod } from "@/components/shared/fatal/xp.fatal";
import { YorhaBsod } from "@/components/shared/fatal/yorha.fatal";
import type { FatalVariant } from "@/types/core/fatal";
import type { FatalScreenProps } from "@/types/core/screen.fatal";
import type { FatalUpdateState, FatalVariantProps } from "@/types/core/shared.fatal";

const renderBsod = createDispatch<[props: FatalVariantProps], ReactNode, FatalVariant>()
  .cases({
    generic: (props) => <GenericBsod {...props} />,
    retroism: (props) => <RetroismBsod {...props} />,
    terminal: (props) => <TerminalBsod {...props} />,
    win7: (props) => <Win7Bsod {...props} />,
    win95: (props) => <Win95Bsod {...props} />,
    xp: (props) => <XpBsod {...props} />,
    yorha: (props) => <YorhaBsod {...props} />,
  })
  .exhaustive();

export function FatalScreen({
  info,
  safe = false,
  onReload,
  onSafeReload,
  onRetry,
}: FatalScreenProps) {
  const [detailsOpen, setDetailsOpen] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [update, setUpdate] = useState<{
    state: FatalUpdateState;
    error: string | null;
    available: Update | null;
  }>({ state: "idle", error: null, available: null });
  const canRetry = info.retryCount < 1;
  const variant = resolveFatalVariant(info.themeName, safe);
  const texts = resolveFatalTexts(info.kind);

  useEffect(() => {
    document.querySelector<HTMLButtonElement>("[data-fatal-reload]")?.focus();
  }, []);

  useHotkeys([{ id: "retry", chord: "Escape", repeat: "once" }], {
    onAction: () => {
      if (info.retryCount < 1) onRetry();
    },
  });

  const copyDetails = (): void => {
    (async () => {
      const text = formatFatalCopy(info);
      const [, pluginError] = await attempt(writeText(text));

      if (pluginError === null) {
        setCopied(true);

        return;
      }

      if (typeof navigator !== "undefined" && navigator.clipboard) {
        const [, nativeError] = await attempt(navigator.clipboard.writeText(text));

        if (nativeError === null) setCopied(true);
      }
    })();
  };

  const checkForUpdate = (): void => {
    if (update.state === "checking" || update.state === "installing") return;
    setUpdate((prev) => ({ ...prev, error: null }));

    if (update.available !== null) {
      const pendingUpdate = update.available;
      setUpdate((prev) => ({ ...prev, state: "installing" }));
      (async () => {
        const [, installError] = await attempt(pendingUpdate.downloadAndInstall());

        if (installError !== null) {
          setUpdate((prev) => ({
            ...prev,
            state: "available",
            error: installError.message,
          }));
        }
      })();

      return;
    }

    setUpdate((prev) => ({ ...prev, state: "checking" }));
    (async () => {
      const [checked, checkError] = await attempt(check());

      if (checkError !== null) {
        setUpdate((prev) => ({ ...prev, state: "error", error: checkError.message }));

        return;
      }

      if (!checked) {
        setUpdate((prev) => ({ ...prev, state: "latest" }));

        return;
      }

      setUpdate((prev) => ({ ...prev, state: "available", available: checked }));
    })();
  };

  const shared = {
    info,
    texts,
    canRetry,
    safe,
    detailsOpen,
    copied,
    onToggleDetails: () => setDetailsOpen((open) => !open),
    onReload,
    onSafeReload,
    onRetry,
    onCopy: copyDetails,
    onCheckUpdate: checkForUpdate,
    updateState: update.state,
    updateError: update.error,
  };

  return renderBsod(variant, shared);
}
