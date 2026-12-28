import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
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
import type { StreamOpen } from "@/types/player/video.player";
import {
  DEFAULT_PLAYER_CONFIG,
  patchPlayerSettings,
  playbackAtoms,
  resetPlayback,
} from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockImplementation(async (command: string) =>
    command === "player_init" ? 17 : undefined,
  );
  listenMock.mockReset();
  listenMock.mockResolvedValue(() => undefined);
  mockDialogOpen.mockResolvedValue(null);
  patchSettings({ language: "ru" });
  patchPlayerSettings({ ...DEFAULT_PLAYER_CONFIG });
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

describe("player session initialization", () => {
  it("keeps controls locked and does not acknowledge or load after initialization fails", async () => {
    resetPlayback();
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "player_init") throw new Error("mpv initialization failed");

      return undefined;
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <PlayerComponent />
      </QueryClientProvider>,
    );
    await act(async () => {});
    expect(invokeMock.mock.calls.filter(([command]) => command === "player_init")).toHaveLength(1);
    expect(
      invokeMock.mock.calls.some(
        ([command]) => command === "player_take_pending_open" || command === "player_load",
      ),
    ).toBe(false);
    expect(container.querySelector<HTMLFieldSetElement>("[data-player-controls]")?.disabled).toBe(
      true,
    );
    expect(notificationAtoms.items.get()).toHaveLength(1);
  });

  it("acknowledges readiness only after settings finish and carries the initialized instance identity", async () => {
    let finishSettings: () => void = () => undefined;
    const settings = new Promise<void>((resolve) => {
      finishSettings = resolve;
    });
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "player_init") return 29;

      if (command === "player_apply_batch") return settings;

      if (command === "player_take_pending_open") return null;

      return undefined;
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <PlayerComponent />
      </QueryClientProvider>,
    );
    await act(async () => {});
    expect(invokeMock.mock.calls.some(([command]) => command === "player_take_pending_open")).toBe(
      false,
    );
    await act(async () => {
      finishSettings();
    });
    const acknowledged = invokeMock.mock.calls.filter(
      ([command]) => command === "player_take_pending_open",
    );
    expect(acknowledged).toHaveLength(1);
    expect(acknowledged[0]?.[1]).toEqual({ instanceId: 29 });
  });
  it("locks playback controls and keyboard transport until the file is ready", async () => {
    resetPlayback();
    playbackAtoms.hasFile.set(true);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <PlayerComponent />
      </QueryClientProvider>,
    );
    await act(async () => {});
    const controls = container.querySelector<HTMLFieldSetElement>("[data-player-controls]");
    expect(controls?.disabled).toBe(true);
    expect(controls?.hasAttribute("inert")).toBe(true);
    invokeMock.mockClear();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", bubbles: true }));
    });
    expect(
      invokeMock.mock.calls.some(
        ([command]) => command === "player_set_property" || command === "player_command",
      ),
    ).toBe(false);
    resetPlayback();
  });

  it("creates the mpv instance once when StrictMode mounts the effect twice", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <PlayerComponent />
        </QueryClientProvider>
      </StrictMode>,
    );
    await act(async () => {});

    const initCalls = invokeMock.mock.calls.filter(([command]) => command === "player_init");
    expect(initCalls).toHaveLength(1);
  });

  it("opens a pending stream only after the mpv event listeners are installed", async () => {
    const order: string[] = [];
    const stream: StreamOpen = {
      sourceId: "kickassanime",
      sourceName: "KickAssAnime",
      mediaId: "kickassanime:abc",
      mediaTitle: "Frieren",
      episodeId: "kickassanime:abc|1",
      episodeNumber: 1,
      episodeTitle: "",
      watchKey: "stream:kickassanime:kickassanime:abc:kickassanime:abc|1",
      headers: {},
      quality: "1080p",
      variantId: "KickAssAnime:ja-JP:slug",
      sources: [],
      mediaUrl: "https://cdn.example/master.m3u8",
      paused: true,
    };
    listenMock.mockImplementation(async (name: string) => {
      order.push(`listen:${name}`);

      return () => undefined;
    });
    invokeMock.mockImplementation(async (command: string) => {
      order.push(command);

      if (command === "player_init") return 17;

      if (command === "player_take_pending_open") {
        return { files: [stream.mediaUrl], startIndex: 0, stream };
      }

      return undefined;
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <PlayerComponent />
      </QueryClientProvider>,
    );
    await act(async () => {});
    await act(async () => {});

    const lastListen = order.findLastIndex((entry) => entry.startsWith("listen:"));
    const open = order.indexOf("player_open_stream");
    expect(lastListen).toBeGreaterThanOrEqual(0);
    expect(open).toBeGreaterThan(lastListen);
    expect(invokeMock.mock.calls.some(([command]) => command === "player_load")).toBe(false);
  });
});
