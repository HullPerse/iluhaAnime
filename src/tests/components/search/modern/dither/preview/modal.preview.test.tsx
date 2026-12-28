import { mockInvoke } from "@/tests/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, type Ref } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { toUserImage } from "@/lib/graphics/image.utils";
import DitherPreviewModal from "@/routes/components/search/modern/dither/preview/modal.preview";
import { notificationAtoms } from "@/store/notification.store";
import { patchSettings } from "@/store/settings.store";
import type { UserImage, UserImageFile } from "@/types/core/userimage";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mockInvoke,
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}));

let lastCanvasSrc = "";
let lastCanvasLevels = 0;
let lastCanvasScale = 0;
vi.mock("@/components/shared/dither.component", () => {
  function MockDitherCanvas({
    src,
    levels,
    scale,
    onReady,
    ref,
  }: {
    src: string;
    levels?: number;
    scale?: number;
    onReady?: () => void;
    ref?: Ref<HTMLCanvasElement>;
  }) {
    useEffect(() => {
      lastCanvasSrc = src;
      lastCanvasLevels = levels ?? 0;
      lastCanvasScale = scale ?? 0;
      onReady?.();
    }, [src, levels, scale, onReady]);

    return <canvas data-testid="preview-canvas" ref={ref} />;
  }

  return { default: MockDitherCanvas };
});
const IMAGE: UserImage = {
  id: "aaa",
  name: "first.png",
  mimeType: "image/png",
  url: "data:image/png;base64,AAAA",
  originalUrl: "data:image/png;base64,OOOO",
  version: "1",
  createdAt: 10,
};

const UPDATED_FILE: UserImageFile = {
  ...IMAGE,
  path: "C:/images/aaa.png",
  originalPath: "C:/images/aaa.original.png",
  version: "2",
};

class FakeImage {
  onload: (() => void) | null = null;

  onerror: (() => void) | null = null;

  crossOrigin = "";

  naturalWidth = 4;

  naturalHeight = 1;

  _src = "";

  get src(): string {
    return this._src;
  }

  set src(value: string) {
    this._src = value;
    queueMicrotask(() => this.onload?.());
  }
}

const errorMessages = () => {
  return notificationAtoms.items
    .get()
    .filter((item) => item.type === "error")
    .map((item) => item.message);
};

afterEach(() => cleanup());

beforeEach(() => {
  patchSettings({ language: "ru" });
  notificationAtoms.items.set([]);
  notificationAtoms.unreadCount.set(0);
  notificationAtoms.dismissed.set([]);
  mockInvoke.mockReset();
  lastCanvasLevels = 0;
  lastCanvasScale = 0;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:image/png;base64,BAKED");
});

describe("DitherPreviewModal", () => {
  it("switches presets", async () => {
    const user = userEvent.setup();
    render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
    await user.click(screen.getByRole<HTMLButtonElement>("button", { name: "Классика" }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Классика" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Без эффекта" }).disabled).toBe(
      false,
    );
  });

  it("bakes the canvas into the database and goes back", async () => {
    const user = userEvent.setup();
    const updated = toUserImage(UPDATED_FILE);
    mockInvoke.mockResolvedValue(UPDATED_FILE);
    const onBack = vi.fn();
    const onSaved = vi.fn();
    render(<DitherPreviewModal image={IMAGE} onBack={onBack} onSaved={onSaved} />);
    await user.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("update_dither_image_data", {
        id: "aaa",
        dataUrl: "data:image/png;base64,BAKED",
      }),
    );
    expect(onSaved).toHaveBeenCalledWith(updated);
    expect(onSaved.mock.calls[0][0].url).toBe("http://asset.localhost/C%3A%2Fimages%2Faaa.png?v=2");
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("notifies when baking fails and stays open", async () => {
    const user = userEvent.setup();
    mockInvoke.mockRejectedValue(new Error("db locked"));
    const onBack = vi.fn();
    const onSaved = vi.fn();
    render(<DitherPreviewModal image={IMAGE} onBack={onBack} onSaved={onSaved} />);
    await user.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() =>
      expect(errorMessages()).toContain("Не удалось сохранить изменённое изображение."),
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it("switches the threshold matrix", async () => {
    const user = userEvent.setup();
    render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
    const bayer = screen.getByRole("button", { name: "Байер 4" });
    const blue = screen.getByRole("button", { name: "Синий 64" });
    expect((bayer as HTMLButtonElement).disabled).toBe(true);
    await user.click(blue);
    expect((blue as HTMLButtonElement).disabled).toBe(true);
    expect((bayer as HTMLButtonElement).disabled).toBe(false);
  });
  it("switches between color and grayscale output", async () => {
    const user = userEvent.setup();
    render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
    const color = screen.getByRole("button", { name: "Цвет" });
    const gray = screen.getByRole("button", { name: "Оттенки серого" });
    expect((color as HTMLButtonElement).disabled).toBe(true);
    await user.click(gray);
    expect((gray as HTMLButtonElement).disabled).toBe(true);
    expect((color as HTMLButtonElement).disabled).toBe(false);
  });

  it("removes a palette entry when its swatch is deleted", async () => {
    const user = userEvent.setup();
    render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Янтарь" }));
    const swatches = screen.getAllByTitle(/#[0-9A-F]{6}/i);
    const initial = swatches.length;
    expect(initial).toBeGreaterThanOrEqual(2);
    await user.click(swatches[0]);
    await user.click(screen.getByRole("button", { name: "x" }));
    expect(screen.getAllByTitle(/#[0-9A-F]{6}/i)).toHaveLength(initial - 1);
  });

  it("holds the canvas render for 200ms after a slider move", () => {
    vi.useFakeTimers();

    try {
      render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
      const initial = lastCanvasLevels;
      expect(initial).toBeGreaterThan(0);
      const levelsSlider = screen.getByRole("slider", { name: "Уровни" });
      fireEvent.keyDown(levelsSlider, { key: "ArrowRight" });
      const live = Number(levelsSlider.getAttribute("aria-valuenow"));
      expect(lastCanvasLevels).toBe(initial);
      act(() => vi.advanceTimersByTime(200));
      expect(lastCanvasLevels).toBe(live);
      expect(live).not.toBe(initial);
    } finally {
      vi.useRealTimers();
    }
  });
  logicPart1();

  it("notifies when palette extraction fails", async () => {
    const user = userEvent.setup();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.stubGlobal("Image", FakeImage);

    try {
      render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
      await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
      await user.click(screen.getByRole("button", { name: "Из изображения" }));
      await waitFor(() =>
        expect(
          notificationAtoms.items
            .get()
            .some((item) => item.message === "Не удалось прочитать цвета изображения."),
        ).toBe(true),
      );
    } finally {
      vi.unstubAllGlobals();
      getContext.mockRestore();
    }
  });
});

function logicPart1() {
  it("holds the canvas scale for 200ms after moving the scale slider", () => {
    vi.useFakeTimers();

    try {
      render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
      expect(lastCanvasScale).toBe(1);
      const scaleSlider = screen.getByRole("slider", { name: "Масштаб канваса" });
      fireEvent.keyDown(scaleSlider, { key: "ArrowLeft" });
      const live = Number(scaleSlider.getAttribute("aria-valuenow"));
      expect(live).toBeCloseTo(0.95, 5);
      expect(lastCanvasScale).toBe(1);
      act(() => vi.advanceTimersByTime(200));
      expect(lastCanvasScale).toBe(live);
    } finally {
      vi.useRealTimers();
    }
  });
  it("applies a palette preset to the swatch strip", async () => {
    const user = userEvent.setup();
    render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Game Boy" }));
    expect(screen.getAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(4);
    expect(screen.getByTitle("#0F380F")).toBeTruthy();
  });

  it("restores the original colors with the Original palette preset", async () => {
    const user = userEvent.setup();
    render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Game Boy" }));
    expect(screen.getAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(4);
    await user.click(screen.getByRole<HTMLButtonElement>("button", { name: "Исходные цвета" }));
    expect(screen.queryAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(0);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Исходные цвета" }).disabled).toBe(
      true,
    );
  });

  it("extracts the palette from the image on demand", async () => {
    const user = userEvent.setup();
    const red = new Uint8ClampedArray([
      255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255,
    ]);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: red })),
    } as unknown as CanvasRenderingContext2D);
    vi.stubGlobal("Image", FakeImage);

    try {
      render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
      await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
      await user.click(screen.getByRole("button", { name: "Из изображения" }));
      await waitFor(() => expect(screen.getByTitle("#FF0000")).toBeTruthy());
    } finally {
      vi.unstubAllGlobals();
      getContext.mockRestore();
    }
  });

  it("applies every palette preset with its swatch count", async () => {
    const user = userEvent.setup();
    render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
    const pick = (name: string) => user.click(screen.getByRole("button", { name }));
    await pick("PICO-8");
    expect(screen.getAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(16);
    await pick("Серая шкала");
    expect(screen.getAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(8);
    await pick("Вейпор");
    expect(screen.getAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(6);
    await pick("Чёрно-белый");
    expect(screen.getAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(2);
  });
  it("re-applies a preset over an extracted palette", async () => {
    const user = userEvent.setup();
    const red = new Uint8ClampedArray([
      255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255,
    ]);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: red })),
    } as unknown as CanvasRenderingContext2D);
    vi.stubGlobal("Image", FakeImage);

    try {
      render(<DitherPreviewModal image={IMAGE} onBack={vi.fn()} onSaved={vi.fn()} />);
      await waitFor(() => expect(lastCanvasSrc).toBeTruthy());
      await user.click(screen.getByRole("button", { name: "Из изображения" }));
      await waitFor(() => expect(screen.getByTitle("#FF0000")).toBeTruthy());
      await user.click(screen.getByRole("button", { name: "Game Boy" }));
      expect(screen.getAllByTitle(/#[0-9A-F]{6}/)).toHaveLength(4);
      expect(screen.queryByTitle("#FF0000")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      getContext.mockRestore();
    }
  });
}
