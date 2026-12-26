import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import BufferingOverlay from "@/routes/components/player/media/buffering.player";
import { playbackAtoms, streamSession } from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";
import type { StreamOpen } from "@/types/player/videoPlayer";

const SHOW_DELAY_MS = 400;

beforeEach(() => {
  patchSettings({ language: "ru" });
  vi.useFakeTimers();
  streamSession.set({} as StreamOpen);
  playbackAtoms.cacheDuration.set(12);
  playbackAtoms.cacheSpeed.set(2_097_152);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  streamSession.set(null);
  playbackAtoms.cacheDuration.set(undefined);
  playbackAtoms.cacheSpeed.set(undefined);
});

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe("BufferingOverlay", () => {
  it("stays out of the frozen frame when playback is fine", () => {
    const { container } = render(<BufferingOverlay visible={false} />);
    advance(SHOW_DELAY_MS);
    expect(container.innerHTML).toBe("");
  });

  it("waits out a short stall instead of flashing on it", () => {
    render(<BufferingOverlay visible />);
    expect(screen.queryByRole("status")).toBeNull();

    advance(SHOW_DELAY_MS - 1);
    expect(screen.queryByRole("status")).toBeNull();

    advance(1);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText("Буферизация")).toBeTruthy();
  });

  it("reports the loaded span and the fill rate instead of a fake percentage", () => {
    render(<BufferingOverlay visible />);
    advance(SHOW_DELAY_MS);

    const detail = screen.getByRole("status").textContent ?? "";
    expect(detail).toContain("0:12 впереди");
    expect(detail).toContain("2.0 MB/s");
    expect(screen.queryByText(/%$/)).toBeNull();
  });

  it("says the file is being read for a local source", () => {
    streamSession.set(null);
    render(<BufferingOverlay visible />);
    advance(SHOW_DELAY_MS);

    expect(screen.getByText("Чтение файла")).toBeTruthy();
    expect(screen.queryByText(/впереди/)).toBeNull();
  });

  it("calls a long wait a stall and names its length", () => {
    render(<BufferingOverlay visible />);
    advance(SHOW_DELAY_MS);
    advance(12_000);

    expect(screen.getByText("Нет данных 12 с")).toBeTruthy();
  });

  it("keeps the overlay up long enough not to blink", () => {
    const { rerender } = render(<BufferingOverlay visible />);
    advance(SHOW_DELAY_MS);
    expect(screen.getByRole("status")).toBeTruthy();

    rerender(<BufferingOverlay visible={false} />);
    expect(screen.getByRole("status")).toBeTruthy();

    advance(SHOW_DELAY_MS);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
