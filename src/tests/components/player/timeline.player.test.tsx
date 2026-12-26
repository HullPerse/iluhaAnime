import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import Timeline from "@/routes/components/player/media/timeline.player";
import { playbackAtoms, streamSession } from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";
import type { MpvChapter, StreamOpen } from "@/types/player/videoPlayer";

beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  patchSettings({ language: "ru" });
  playbackAtoms.timePos.set(0);
  playbackAtoms.network.set(undefined);
  playbackAtoms.seekable.set(undefined);
  playbackAtoms.cacheDuration.set(undefined);
  playbackAtoms.cacheStart.set(undefined);
  playbackAtoms.cacheEnd.set(undefined);
  playbackAtoms.seekableRanges.set(undefined);
  streamSession.set(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  cleanup();
  playbackAtoms.network.set(undefined);
  playbackAtoms.seekable.set(undefined);
  streamSession.set(null);
});

it("renders a full noninteractive timeline for a live source even with a changing duration", () => {
  playbackAtoms.network.set(true);
  playbackAtoms.seekable.set(false);
  const { getByRole, queryByRole, bar, onScrub, onCommitSeek, rerender } = renderTimeline(20);
  expect(queryByRole("slider")).toBeNull();
  expect(getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  fireEvent.pointerDown(bar, { button: 0, clientX: 80 });
  fireEvent.keyDown(bar, { key: "ArrowRight" });
  expect(onScrub).not.toHaveBeenCalled();
  expect(onCommitSeek).not.toHaveBeenCalled();
  rerender(
    <Timeline
      duration={800}
      chapters={[]}
      seekTarget={null}
      onScrub={onScrub}
      onCommitSeek={onCommitSeek}
    />
  );
  expect(getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
});

const renderTimeline = (
  duration = 1400,
  chapters: MpvChapter[] = [{ time: 0, title: "Opening", end: 89 }]
) => {
  const callbacks = { onScrub: vi.fn(), onCommitSeek: vi.fn() };
  const result = render(
    <Timeline duration={duration} chapters={chapters} seekTarget={null} {...callbacks} />
  );
  const bar = result.container.querySelector(".h-4");

  if (!bar) throw new Error("timeline bar not found");

  return { ...result, bar, ...callbacks };
};

it("marks both edges of a detected opening when the file has no chapters", () => {
  const { bar } = renderTimeline(1000, [
    { title: "Opening", time: 80, end: 170 },
    { title: "Episode", time: 170 },
  ]);
  const marks = [...bar.querySelectorAll(".bg-muted")].map(
    (mark) => (mark as HTMLElement).style.left
  );

  expect(marks).toEqual(["8%", "17%"]);
});

it("keeps the time field width when duration loads and remaining time is toggled", () => {
  const props = { chapters: [], seekTarget: null, onScrub: vi.fn(), onCommitSeek: vi.fn() };
  const { getByRole, rerender } = render(<Timeline duration={0} {...props} />);
  const time = getByRole("button", { pressed: false });
  const initialWidth = time.style.width;
  expect(initialWidth).not.toBe("");
  rerender(<Timeline duration={7325} {...props} />);
  expect(time.textContent).toContain("2:02:05");
  expect(time.style.width).toBe(initialWidth);
  fireEvent.click(time);
  expect(time.getAttribute("aria-pressed")).toBe("true");
  expect(time.style.width).toBe(initialWidth);
});

describe("Timeline hover tooltip", () => {
  it("shows time with no thumbnail image", () => {
    const { bar, container } = renderTimeline();
    fireEvent.mouseMove(bar, { clientX: 100 });
    const tooltip = container.querySelector(".bottom-full");
    expect(tooltip).not.toBeNull();
    expect(tooltip?.textContent).toContain("0:00");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[role="img"]')).toBeNull();
  });

  it("shows the chapter title under the cursor", () => {
    const { bar, container } = renderTimeline();
    fireEvent.mouseMove(bar, { clientX: 100 });
    expect(container.textContent).toContain("Opening");
  });

  it("clears the tooltip when the cursor leaves the bar", () => {
    const { bar, container } = renderTimeline();
    fireEvent.mouseMove(bar, { clientX: 100 });
    expect(container.querySelector(".bottom-full")).not.toBeNull();
    fireEvent.mouseLeave(bar);
    expect(container.querySelector(".bottom-full")).toBeNull();
  });

  it("clears hover on outside movement and window blur without a mouseleave", () => {
    const { bar, container } = renderTimeline();
    fireEvent.mouseMove(bar, { clientX: 100 });
    fireEvent.pointerMove(document.body);
    expect(container.querySelector(".bottom-full")).toBeNull();

    fireEvent.mouseMove(bar, { clientX: 100 });
    fireEvent.blur(window);
    expect(container.querySelector(".bottom-full")).toBeNull();
  });
});

describe("Timeline buffered span", () => {
  it("leaves gaps between disjoint ranges reported by mpv", () => {
    streamSession.set({} as StreamOpen);
    playbackAtoms.seekableRanges.set([
      { start: 5, end: 15 },
      { start: 50, end: 65 },
    ]);
    const { getAllByTestId } = renderTimeline(100);
    expect(
      getAllByTestId("timeline-buffered-track").map((track) => ({
        left: track.style.left,
        width: track.style.width,
      }))
    ).toEqual([
      { left: "5%", width: "10%" },
      { left: "50%", width: "15%" },
    ]);
  });
  const streaming = () => streamSession.set({} as StreamOpen);

  it("draws nothing for a local file", () => {
    playbackAtoms.timePos.set(280);
    playbackAtoms.cacheDuration.set(140);
    const { bar, queryByTestId } = renderTimeline(1400);

    expect(queryByTestId("timeline-buffered-track")).toBeNull();
    fireEvent.mouseMove(bar, { clientX: 100 });

    expect(queryByTestId("timeline-buffered")).toBeNull();
  });

  it("keeps a thin track visible without hover and fills it on hover", () => {
    streaming();
    playbackAtoms.timePos.set(280);
    playbackAtoms.cacheStart.set(280);
    playbackAtoms.cacheEnd.set(420);
    const { bar, getByTestId, queryByTestId } = renderTimeline(1400);

    expect(queryByTestId("timeline-buffered")).toBeNull();
    const track = getByTestId("timeline-buffered-track");
    expect(track.style.left).toBe("20%");
    expect(track.style.width).toBe("10%");

    fireEvent.mouseMove(bar, { clientX: 100 });

    const buffered = getByTestId("timeline-buffered");
    expect(buffered.style.left).toBe("20%");
    expect(buffered.style.width).toBe("10%");
  });

  it("includes the back buffer mpv kept behind the playhead", () => {
    streaming();
    playbackAtoms.timePos.set(280);
    playbackAtoms.cacheStart.set(210);
    playbackAtoms.cacheEnd.set(350);
    const { getByTestId } = renderTimeline(1400);

    const track = getByTestId("timeline-buffered-track");
    expect(track.style.left).toBe("15%");
    expect(track.style.width).toBe("10%");
  });

  it("falls back to the reported cache duration when the timestamps are missing", () => {
    streaming();
    playbackAtoms.timePos.set(280);
    playbackAtoms.cacheDuration.set(140);
    const { getByTestId } = renderTimeline(1400);

    const track = getByTestId("timeline-buffered-track");
    expect(track.style.left).toBe("20%");
    expect(track.style.width).toBe("10%");
  });

  it("shows no span before the cache reports one", () => {
    streaming();
    const { bar, queryByTestId } = renderTimeline(1400);
    fireEvent.mouseMove(bar, { clientX: 100 });

    expect(queryByTestId("timeline-buffered-track")).toBeNull();
    expect(queryByTestId("timeline-buffered")).toBeNull();
  });

  it("does not draw past the end of the video", () => {
    streaming();
    playbackAtoms.timePos.set(1330);
    playbackAtoms.cacheStart.set(1330);
    playbackAtoms.cacheEnd.set(1530);
    const { getByTestId } = renderTimeline(1400);

    const track = getByTestId("timeline-buffered-track");
    expect(track.style.left).toBe("95%");
    expect(track.style.width).toBe("5%");
  });

  it("keeps the buffered state out of the hover tooltip", () => {
    streaming();
    playbackAtoms.timePos.set(0);
    playbackAtoms.cacheStart.set(0);
    playbackAtoms.cacheEnd.set(140);
    const { bar, container } = renderTimeline(1400);
    fireEvent.mouseMove(bar, { clientX: 100 });
    const tooltip = container.querySelector(".bottom-full")?.textContent ?? "";
    expect(tooltip).toContain("0:00");
    expect(tooltip).not.toContain("Buffered to");
    expect(tooltip).not.toContain("Will need loading");

    fireEvent.mouseMove(bar, { clientX: 1350 });
    const outside = container.querySelector(".bottom-full")?.textContent ?? "";
    expect(outside).not.toContain("Buffered to");
    expect(outside).not.toContain("Will need loading");
  });
});

describe("Timeline scrub", () => {
  it("exposes keyboard seeking and cancels a drag when focus is lost", () => {
    const { bar, getByRole, onCommitSeek, onScrub } = renderTimeline(100);
    expect(getByRole("slider").getAttribute("aria-valuemax")).toBe("100");
    fireEvent.keyDown(bar, { key: "End" });
    expect(onCommitSeek).toHaveBeenLastCalledWith(100);
    fireEvent.pointerDown(bar, { clientX: 10, button: 0 });
    fireEvent.blur(window);
    fireEvent.pointerMove(window, { clientX: 30 });
    fireEvent.pointerUp(window, { clientX: 30 });
    expect(onScrub).not.toHaveBeenCalled();
    expect(onCommitSeek).toHaveBeenCalledTimes(1);
    expect(document.body.style.userSelect).toBe("");
  });

  it("scrubs live and commits on release", () => {
    const { bar, onScrub, onCommitSeek } = renderTimeline();
    fireEvent.pointerDown(bar, { clientX: 100, button: 0 });
    fireEvent.pointerMove(window, { clientX: 150 });
    expect(onScrub).toHaveBeenCalled();
    fireEvent.pointerUp(window, { clientX: 150 });
    expect(onCommitSeek).toHaveBeenCalledTimes(1);
  });

  it("hides a captured drag tooltip outside the bar and on release", () => {
    const { bar, container, onCommitSeek, onScrub } = renderTimeline(100);
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 16));
    const tooltip = () => container.querySelector(".bottom-full");
    fireEvent.pointerDown(bar, { clientX: 10, clientY: 8, button: 0 });
    expect(tooltip()).not.toBeNull();

    fireEvent.pointerMove(bar, { clientX: 50, clientY: 30 });
    fireEvent.mouseMove(bar, { clientX: 50, clientY: 30 });
    expect(onScrub).toHaveBeenCalledWith(50);
    expect(tooltip()).toBeNull();

    fireEvent.pointerMove(bar, { clientX: 60, clientY: 8 });
    expect(tooltip()).not.toBeNull();
    fireEvent.pointerUp(bar, { clientX: 75, clientY: 30 });
    expect(onCommitSeek).toHaveBeenCalledWith(75);
    expect(tooltip()).toBeNull();
  });

  it("clears the chapter tooltip when pointer capture is lost", () => {
    const { bar, container, onCommitSeek } = renderTimeline();
    fireEvent.pointerDown(bar, { clientX: 10, button: 0 });
    expect(container.querySelector(".bottom-full")).not.toBeNull();
    fireEvent.lostPointerCapture(bar);
    expect(container.querySelector(".bottom-full")).toBeNull();
    expect(onCommitSeek).not.toHaveBeenCalled();
  });

  it("keeps the original scale and geometry until the drag commits", () => {
    const { bar, rerender, onScrub, onCommitSeek } = renderTimeline(100, []);
    const bounds = vi
      .spyOn(bar, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(0, 0, 100, 16));
    fireEvent.pointerDown(bar, { clientX: 75, button: 0 });
    bounds.mockReturnValue(new DOMRect(0, 0, 200, 16));
    rerender(
      <Timeline
        duration={250}
        chapters={[]}
        seekTarget={null}
        onScrub={onScrub}
        onCommitSeek={onCommitSeek}
      />
    );
    fireEvent.pointerMove(window, { clientX: 75 });
    expect(onScrub).toHaveBeenLastCalledWith(75);
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    fireEvent.pointerUp(window, { clientX: 75 });
    expect(onCommitSeek).toHaveBeenCalledWith(75);
    expect(bar.getAttribute("aria-valuemax")).toBe("250");
  });
});

describe("Timeline remaining toggle", () => {
  const toggleName = "Переключить прошедшее / оставшееся время";

  it("toggles between elapsed and remaining on click", () => {
    const { getByRole } = renderTimeline();
    const toggle = getByRole("button", { name: toggleName });
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle.textContent).toBe("0:00 / 23:20");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.textContent).toBe("-23:20");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.textContent).toBe("0:00 / 23:20");
  });

  it("keeps the hint visible in both modes", () => {
    const { getByRole } = renderTimeline();
    const toggle = getByRole("button", { name: toggleName });
    expect(toggle.getAttribute("aria-label")).toBe(toggleName);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-label")).toBe(toggleName);
  });

  it("shows elapsed when the duration is unknown", () => {
    const { getByRole } = renderTimeline(0);
    const toggle = getByRole("button", { name: toggleName });
    fireEvent.click(toggle);
    expect(toggle.textContent).toBe("0:00 / 0:00");
  });
});
