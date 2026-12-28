import { defaultWindowIcon } from "@tauri-apps/api/app";
import { Menu } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useMemo, useRef } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import {
  buildTrayMenuEntries,
  shouldHideOnClose,
  TRAY_ICON_ID,
} from "@/lib/core/system/tray.utils";
import { useCell } from "@hullperse/hp_utils/react";
import {
  attempt,
  attemptSequence,
  attemptSync,
  reportBackgroundError,
} from "@hullperse/hp_utils/attempt";
import { settingsAtoms } from "@/store/settings.store";
import type { TabId } from "@/types/ui/settings";
import type { TrayTab } from "@/types/core/tray";

async function showMainWindow(): Promise<void> {
  const window = getCurrentWindow();
  const error = await attemptSequence([
    () => window.show(),
    () => window.unminimize(),
    () => window.setFocus(),
  ]);

  if (error) reportBackgroundError("tray.show", error);
}

export function useTray(tabs: readonly TrayTab[], onSelectTab: (tab: TabId) => void): void {
  const { t } = useI18n();
  const minimizeToTray = useCell(settingsAtoms.minimizeToTray);
  const minimizeToTrayRef = useRef<boolean>(minimizeToTray);
  const selectRef = useRef<(tab: TabId) => void>(onSelectTab);
  const allowQuitRef = useRef<boolean>(false);
  const entries = useMemo<import("@/types/core/tray").TrayMenuEntry[]>(
    () => buildTrayMenuEntries(tabs, t("settings.tray.quit")),
    [tabs, t],
  );

  useEffect(() => {
    selectRef.current = onSelectTab;
  });

  useEffect(() => {
    minimizeToTrayRef.current = minimizeToTray;
  });

  useEffect(() => {
    let disposed = false;
    const quitApp = async () => {
      allowQuitRef.current = true;
      const [, error] = await attempt(getCurrentWindow().close());

      if (error) {
        allowQuitRef.current = false;
        reportBackgroundError("tray.quit", error);
      }
    };

    (async () => {
      const [menu, menuError] = await attempt(
        Menu.new({
          items: entries.map((entry) => {
            if (entry.kind === "separator") return { item: "Separator" };

            if (entry.kind === "quit") {
              return {
                id: entry.id,
                text: entry.text,
                action: () => {
                  quitApp();
                },
              };
            }

            return {
              id: entry.id,
              text: entry.text,
              action: () => {
                selectRef.current(entry.tabId);
                showMainWindow();
              },
            };
          }),
        }),
      );

      if (menuError || !menu || disposed) {
        if (menuError) reportBackgroundError("tray.menu", menuError);

        return;
      }

      const [existing] = await attempt(TrayIcon.getById(TRAY_ICON_ID));

      if (disposed) return;

      if (existing) {
        const [, setMenuError] = await attempt(existing.setMenu(menu));

        if (setMenuError) reportBackgroundError("tray.menu", setMenuError);

        return;
      }

      const [icon] = await attempt(defaultWindowIcon());

      if (disposed) return;
      const [, createError] = await attempt(
        TrayIcon.new({
          id: TRAY_ICON_ID,
          icon: icon ?? undefined,
          tooltip: "iluhaAnime",
          menu,
          showMenuOnLeftClick: false,
          action: (event) => {
            if (event.type !== "Click" && event.type !== "DoubleClick") return;

            if (event.button !== "Left") return;
            showMainWindow();
          },
        }),
      );

      if (createError) reportBackgroundError("tray.create", createError);
    })();

    return () => {
      disposed = true;
    };
  }, [entries]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const hideWindow = async () => {
      const [, error] = await attempt(getCurrentWindow().hide());

      if (error) reportBackgroundError("tray.hide", error);
    };

    const [listening, syncError] = attemptSync(() =>
      getCurrentWindow().onCloseRequested((event) => {
        if (!shouldHideOnClose(minimizeToTrayRef.current, allowQuitRef.current)) return;
        event.preventDefault();
        hideWindow();
      }),
    );

    if (syncError) {
      reportBackgroundError("tray.close-requested", syncError);

      return undefined;
    }

    listening
      .then((cleanup) => {
        if (disposed) cleanup();
        else unlisten = cleanup;

        return null;
      })
      .catch((error) => reportBackgroundError("tray.close-requested", error));

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}
