import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { mockInvoke as invokeMock, mockDialogOpen } from "@/tests/mocks";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: mockDialogOpen,
}));

import { fetchVideoCard, resetCardCache } from "@/lib/core/player/cardCache.utils";
import PlaylistBody from "@/routes/components/player/media/playlist.player";
import { playbackAtoms } from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";

const ENTRIES = [
  { index: 0, filename: "D:/a.mkv", title: "" },
  { index: 1, filename: "D:/b.mkv", title: "" },
];

const props = () => {
  return {
    onPlay: () => Promise.resolve(),
    onRemove: () => Promise.resolve(),
    onMove: () => Promise.resolve(),
  };
};

beforeEach(() => {
  resetCardCache();
  invokeMock.mockReset();
  invokeMock.mockImplementation((command: unknown) => {
    if (command === "player_playlist_entries") return Promise.resolve(ENTRIES);

    if (command === "get_video_card")
      return Promise.resolve({ path: "thumb.jpg", duration: 10, size: 100 });

    return Promise.resolve(undefined);
  });
  mockDialogOpen.mockResolvedValue(null);
  patchSettings({ language: "ru" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type IntersectionHandler = (entries: Array<{ isIntersecting: boolean }>) => void;

const stubIntersectionObserver = (): { trigger: (visible: boolean) => void } => {
  let handler: IntersectionHandler | null = null;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionHandler) {
        handler = callback;
      }

      observe(): void {}

      unobserve(): void {}

      disconnect(): void {}
    }
  );

  return {
    trigger: (visible: boolean) => {
      act(() => {
        handler?.([{ isIntersecting: visible }]);
      });
    },
  };
};

describe("PlaylistBody thumbnails", () => {
  it.each(["m3u", "m3u8"])(
    "accepts and appends a .%s playlist through the native picker",
    async (extension) => {
      const path = `D:/streams/channels.${extension}`;
      mockDialogOpen.mockResolvedValue([path]);
      render(<PlaylistBody {...props()} />);
      fireEvent.click(screen.getByRole("button", { name: "Добавить файлы" }));

      await vi.waitFor(() => {
        expect(mockDialogOpen).toHaveBeenCalledWith(
          expect.objectContaining({
            filters: [
              { name: "Видео и плейлисты", extensions: expect.arrayContaining(["m3u", "m3u8"]) },
            ],
          })
        );
        expect(invokeMock).toHaveBeenCalledWith("player_append_files", {
          files: [path],
          mode: "append",
        });
      });
    }
  );

  it("syncs a prefetched card that lands after mount instead of sticking null", async () => {
    const { trigger } = stubIntersectionObserver();
    playbackAtoms.path.set("D:/a.mkv");
    const { container } = render(<PlaylistBody {...props()} />);
    await vi.waitFor(() => {
      expect(container.querySelectorAll('[data-testid="playlist-card"]')).toHaveLength(2);
    });
    const second = container.querySelectorAll('[data-testid="playlist-card"]')[1];
    expect(second.querySelector('img[src*="thumb"]')).toBeNull();
    const prefilled = await fetchVideoCard("D:/b.mkv");

    if (!prefilled) throw new Error("prefill fetch returned null");
    trigger(true);
    await vi.waitFor(() => {
      expect(second.querySelector('img[src*="thumb"]')).not.toBeNull();
    });
    const bFetches = invokeMock.mock.calls.filter(
      ([c, args]) => c === "get_video_card" && (args as { path?: string }).path === "D:/b.mkv"
    );
    expect(bFetches).toHaveLength(1);
  });

  it("fetches its own card when nothing is cached", async () => {
    const { container } = render(<PlaylistBody {...props()} />);
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="playlist-card"]')).not.toBeNull();
    });
    await vi.waitFor(() => {
      expect(container.querySelector('img[src*="thumb"]')).not.toBeNull();
    });
    expect(invokeMock).toHaveBeenCalledWith("get_video_card", { path: "D:/a.mkv" });
  });
});

describe("PlaylistBody focus ring", () => {
  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      writable: true,
      value: scrollIntoView,
    });
  });

  afterEach(() => {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("marks the focused row, scrolls it into view, and drops the mark after", async () => {
    const { container, rerender } = render(<PlaylistBody {...props()} focusedIndex={1} />);
    await vi.waitFor(() => {
      expect(container.querySelectorAll('[data-testid="playlist-card"]')).toHaveLength(2);
    });
    const cards = container.querySelectorAll<HTMLElement>('[data-testid="playlist-card"]');
    expect(cards[0].dataset.focused).toBeUndefined();
    expect(cards[1].dataset.focused).toBe("true");
    await vi.waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    });

    scrollIntoView.mockClear();
    rerender(<PlaylistBody {...props()} focusedIndex={null} />);
    expect(container.querySelector('[data-focused="true"]')).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("ignores a focused index that left the list", async () => {
    const { container } = render(<PlaylistBody {...props()} focusedIndex={9} />);
    await vi.waitFor(() => {
      expect(container.querySelectorAll('[data-testid="playlist-card"]')).toHaveLength(2);
    });
    expect(container.querySelector('[data-focused="true"]')).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("PlaylistBody mutations", () => {
  const entriesCalls = (): number => {
    return invokeMock.mock.calls.filter(([command]) => command === "player_playlist_entries")
      .length;
  };

  it("does not refetch entries after remove (count subscriber covers it)", async () => {
    const onRemove = vi.fn(() => Promise.resolve());
    render(<PlaylistBody {...props()} onRemove={onRemove} />);
    const [remove] = await screen.findAllByRole("button", { name: "Убрать из очереди" });
    fireEvent.click(remove);
    await vi.waitFor(() => {
      expect(onRemove).toHaveBeenCalledTimes(1);
    });
    await vi.waitFor(() => {
      expect(entriesCalls()).toBe(1);
    });
    await act(async () => {});
    expect(entriesCalls()).toBe(1);
  });

  it("still refetches entries after move (count is unchanged)", async () => {
    const onMove = vi.fn(() => Promise.resolve());
    render(<PlaylistBody {...props()} onMove={onMove} />);
    const [moveDown] = await screen.findAllByRole("button", { name: "Ниже" });
    fireEvent.click(moveDown);
    await vi.waitFor(() => {
      expect(onMove).toHaveBeenCalledTimes(1);
    });
    await vi.waitFor(() => {
      expect(entriesCalls()).toBe(2);
    });
  });
});
