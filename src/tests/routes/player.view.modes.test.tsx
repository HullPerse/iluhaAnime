import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  mockInvoke as invokeMock,
  mockListen as listenMock,
  mockDialogOpen,
  mockSetAlwaysOnTop,
  mockStartDragging,
} from "@/tests/mocks";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: listenMock,
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isFullscreen: () => Promise.resolve(false),
    setFullscreen: () => Promise.resolve(undefined),
    setAlwaysOnTop: mockSetAlwaysOnTop,
    startDragging: mockStartDragging,
  }),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: mockDialogOpen,
}));

import PlayerComponent from "@/routes/components/player/player.component";
import { notificationAtoms } from "@/store/notification.store";
import {
  DEFAULT_PLAYER_CONFIG,
  patchPlayerSettings,
  playbackAtoms,
  playerAtoms,
  resetPlayback,
  setAlwaysOnTop,
  setAutoHide,
} from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";

const pressKey = (code: string, options: { ctrlKey?: boolean } = {}): void => {
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      code,
      ctrlKey: options.ctrlKey ?? false,
    }),
  );
};

const headerVisible = (): boolean => {
  return screen.queryByRole("button", { name: "Настройки" }) !== null;
};

const fullBarVisible = (): boolean => {
  return screen.queryByRole("button", { name: /предыдущ(ий файл|ая глава)/iu }) !== null;
};

const slimBarVisible = (): boolean => {
  return screen.queryAllByRole("button", { name: "Воспроизведение / пауза" }).length === 1;
};

const slimBarHidden = (): boolean => {
  const button = screen.queryByRole("button", { name: "Воспроизведение / пауза" });

  if (!button) return true;

  return button.closest(".transition-opacity")?.classList.contains("opacity-0") ?? false;
};

const video = (): HTMLDivElement => {
  const node = document.querySelector<HTMLDivElement>("[data-player-video]");

  if (!node) throw new Error("video container missing");

  return node;
};

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockImplementation(async (command: string) =>
    command === "player_init" ? 17 : undefined,
  );
  listenMock.mockReset();
  listenMock.mockResolvedValue(() => undefined);
  mockDialogOpen.mockResolvedValue(null);
  mockSetAlwaysOnTop.mockReset();
  mockSetAlwaysOnTop.mockResolvedValue(undefined);
  mockStartDragging.mockReset();
  mockStartDragging.mockResolvedValue(undefined);
  patchSettings({ language: "ru" });
  patchPlayerSettings({ ...DEFAULT_PLAYER_CONFIG });
  setAlwaysOnTop(false);
  resetPlayback();
  notificationAtoms.items.set([]);
  notificationAtoms.unreadCount.set(0);
  notificationAtoms.dismissed.set([]);
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}

      unobserve(): void {}

      disconnect(): void {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const mountPlayer = async (): Promise<void> => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <PlayerComponent />
    </QueryClientProvider>,
  );
  await act(async () => {});
};

describe("player view modes", () => {
  logicPart1();

  it("toggles always on top on ctrl+a and persists the flag", async () => {
    await mountPlayer();
    await act(async () => {
      pressKey("KeyA", { ctrlKey: true });
    });
    expect(playerAtoms.alwaysOnTop.get()).toBe(true);
    expect(mockSetAlwaysOnTop).toHaveBeenLastCalledWith(true);

    await act(async () => {
      pressKey("KeyA", { ctrlKey: true });
    });
    expect(playerAtoms.alwaysOnTop.get()).toBe(false);
    expect(mockSetAlwaysOnTop).toHaveBeenLastCalledWith(false);
  });

  it("applies the stored always on top flag when the window opens", async () => {
    setAlwaysOnTop(true);
    await mountPlayer();
    expect(mockSetAlwaysOnTop).toHaveBeenCalledWith(true);
  });

  it("keeps the confirmed pin state when Windows rejects the toggle", async () => {
    await mountPlayer();
    mockSetAlwaysOnTop.mockRejectedValueOnce(new Error("window unavailable"));
    await act(async () => {
      pressKey("KeyA", { ctrlKey: true });
    });
    expect(playerAtoms.alwaysOnTop.get()).toBe(false);
  });

  it("drags the window from the video in a preset without header", async () => {
    await mountPlayer();
    act(() => {
      pressKey("Digit1");
    });
    const node = video();
    fireEvent.mouseDown(node, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.mouseMove(node, { clientX: 112, clientY: 100 });
    expect(mockStartDragging).toHaveBeenCalledTimes(1);
  });

  it("keeps a plain click on the video a click, not a drag", async () => {
    await mountPlayer();
    act(() => {
      pressKey("Digit1");
    });
    const node = video();
    fireEvent.mouseDown(node, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.mouseMove(node, { clientX: 102, clientY: 101 });
    fireEvent.mouseUp(node, { button: 0, clientX: 102, clientY: 101 });
    expect(mockStartDragging).not.toHaveBeenCalled();
  });

  it("uses the video click preference without disabling the Space key or pause button", async () => {
    patchSettings({ playerType: "default" });
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "player_init") return 17;

      if (command === "player_take_pending_open" || command === "player_get_property") {
        return null;
      }

      return undefined;
    });
    await mountPlayer();
    const onPlayerEvent = listenMock.mock.calls.find(([name]) => name === "player-event")?.[1];
    expect(onPlayerEvent).toBeTypeOf("function");
    await act(async () => {
      playbackAtoms.hasFile.set(true);
      playbackAtoms.paused.set(false);
      onPlayerEvent({ payload: { kind: "file-loaded" } });
    });
    expect(video().dataset.playerReady).toBe("true");

    fireEvent.click(video());
    expect(playbackAtoms.paused.get()).toBe(true);

    act(() => {
      patchPlayerSettings({ pauseOnVideoClick: false });
      playbackAtoms.paused.set(false);
    });
    fireEvent.click(video());
    expect(playbackAtoms.paused.get()).toBe(false);

    act(() => pressKey("Space"));
    expect(playbackAtoms.paused.get()).toBe(true);

    act(() => playbackAtoms.paused.set(false));
    const pause = screen
      .getAllByRole<HTMLButtonElement>("button", { name: "Воспроизведение / пауза" })
      .find((button) => !button.disabled);

    if (!pause) throw new Error("pause button missing");
    fireEvent.click(pause);
    expect(playbackAtoms.paused.get()).toBe(true);
  });

  it("does not drag the window from the video while the header exists", async () => {
    await mountPlayer();
    const node = video();
    fireEvent.mouseDown(node, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.mouseMove(node, { clientX: 140, clientY: 100 });
    expect(mockStartDragging).not.toHaveBeenCalled();
  });

  it("opens the context menu on the video in the default style when enabled", async () => {
    patchSettings({ playerContextMenu: true, playerType: "default" });
    await mountPlayer();
    act(() => {
      fireEvent.contextMenu(video(), { clientX: 20, clientY: 20 });
    });
    await act(async () => {});
    const items = document.querySelectorAll('[role="menu"], [role="menuitem"]');
    expect(items.length).toBeGreaterThan(0);
  });
});

function logicPart1() {
  it("starts in the normal preset with the full chrome", async () => {
    await mountPlayer();
    expect(headerVisible()).toBe(true);
    expect(fullBarVisible()).toBe(true);
    expect(slimBarVisible()).toBe(false);
  });

  it("keeps the slim bar on 1 and auto-hides it", async () => {
    await mountPlayer();
    act(() => {
      pressKey("Digit1");
    });
    expect(headerVisible()).toBe(false);
    expect(fullBarVisible()).toBe(false);
    expect(slimBarVisible()).toBe(true);
    expect(slimBarHidden()).toBe(false);

    await act(async () => {
      vi.advanceTimersByTime(3200);
    });
    expect(slimBarHidden()).toBe(true);

    await act(async () => {
      fireEvent.mouseMove(window);
    });
    expect(slimBarHidden()).toBe(false);

    expect(video()).toBeTruthy();
  });

  it("gives the slim bar on 2 and keeps it visible", async () => {
    await mountPlayer();
    act(() => {
      pressKey("Digit2");
    });
    expect(headerVisible()).toBe(false);
    expect(fullBarVisible()).toBe(false);
    expect(slimBarVisible()).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(3200);
    });
    expect(slimBarHidden()).toBe(false);
  });

  it("keeps the compact bar visible even with the auto-hide setting on", async () => {
    setAutoHide(true);
    await mountPlayer();
    act(() => {
      pressKey("Digit2");
    });
    await act(async () => {
      vi.advanceTimersByTime(3200);
    });
    expect(slimBarVisible()).toBe(true);
    expect(slimBarHidden()).toBe(false);
  });

  it("restores the windowed layout on 3", async () => {
    await mountPlayer();
    act(() => {
      pressKey("Digit1");
    });
    expect(headerVisible()).toBe(false);
    act(() => {
      pressKey("Digit3");
    });
    expect(headerVisible()).toBe(true);
    expect(fullBarVisible()).toBe(true);
  });

  it("switches cinema off when a reduced preset takes over", async () => {
    await mountPlayer();
    const cinemaButton = screen.getByRole("button", { name: "Кинорежим" });
    expect(cinemaButton.getAttribute("title")).toBe("Кинорежим");

    fireEvent.click(cinemaButton);
    expect(screen.getByRole("button", { name: "Кинорежим" }).getAttribute("title")).toBe(
      "Выйти из кинорежима",
    );

    act(() => {
      pressKey("Digit1");
    });
    act(() => {
      pressKey("Digit3");
    });
    expect(screen.getByRole("button", { name: "Кинорежим" }).getAttribute("title")).toBe(
      "Кинорежим",
    );
  });

  it("returns from a reduced preset to normal on escape", async () => {
    await mountPlayer();
    act(() => {
      pressKey("Digit2");
    });
    expect(headerVisible()).toBe(false);

    await act(async () => {
      pressKey("Escape");
    });
    await act(async () => {});

    expect(headerVisible()).toBe(true);
    expect(fullBarVisible()).toBe(true);
  });
}
