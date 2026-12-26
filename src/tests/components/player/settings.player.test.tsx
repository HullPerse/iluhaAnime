import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { mockConvertFileSrc, mockInvoke } from "@/tests/mocks";

vi.mock("@tauri-apps/api/core", () => ({ invoke: mockInvoke, convertFileSrc: mockConvertFileSrc }));

import SettingsPanel from "@/routes/components/player/media/settings.player";
import { DEFAULT_PLAYER_SETTINGS } from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";
import type { PlayerSettings } from "@/types/player/videoPlayer";

const callbacks = () => {
  return {
    onPatchSettings: vi.fn(),
    onHwdec: vi.fn(),
    onSeekMode: vi.fn(),
    onEofMode: vi.fn(),
    onAutoHide: vi.fn(),
    onProfile: vi.fn(),
  };
};

const PANEL_DEFAULTS: PlayerSettings = { ...DEFAULT_PLAYER_SETTINGS };

const renderPanel = (settings: PlayerSettings = PANEL_DEFAULTS, streaming = false) => {
  const spies = callbacks();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SettingsPanel
        settings={settings}
        hwdec="auto-safe"
        seekMode="keyframes"
        eofMode="none"
        autoHide={false}
        profile="basic"
        streaming={streaming}
        {...spies}
      />
    </QueryClientProvider>
  );

  return spies;
};

const chooseOption = async (
  combobox: HTMLElement,
  index: number,
  user: ReturnType<typeof userEvent.setup>
): Promise<void> => {
  await user.click(combobox);
  const options = await screen.findAllByRole("option");
  await user.click(options[index]);
};

beforeEach(() => {
  patchSettings({ language: "ru" });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SettingsPanel selects", () => {
  it("lets the user move the chapter offset below zero", () => {
    const spies = renderPanel();
    const slider = screen.getByRole("slider", { name: "Смещение глав" });

    expect(slider.getAttribute("aria-valuenow")).toBe("0");
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ chapterOffset: -1 });
  });

  it("hides the local playback profile for a stream", () => {
    renderPanel(PANEL_DEFAULTS, true);
    expect(screen.queryByText("Профиль воспроизведения (локальные файлы)")).toBeNull();
  });

  it("offers next-stream prefetch separately from the fade slider", () => {
    const spies = renderPanel(PANEL_DEFAULTS, true);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Предзагружать ссылку следующего эпизода" })
    );
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ prefetchNextStream: true });
  });

  it.each([
    { name: "Аппаратное декодирование", option: 1, payload: ["d3d11va"], spy: "onHwdec" },
    { name: "Перемотка", option: 1, payload: ["exact"], spy: "onSeekMode" },
    { name: "В конце файла", option: 1, payload: ["pause"], spy: "onEofMode" },
    {
      name: "Профиль воспроизведения (локальные файлы)",
      option: 1,
      payload: ["speed"],
      spy: "onProfile",
    },
    {
      name: "Примарис дисплея",
      option: 1,
      payload: [{ targetPrim: "bt.709" }],
      spy: "onPatchSettings",
    },
    {
      name: "Кривая передачи дисплея",
      option: 2,
      payload: [{ targetTrc: "srgb" }],
      spy: "onPatchSettings",
    },
    { name: "Тонемаппинг", option: 1, payload: [{ toneMap: "manual" }], spy: "onPatchSettings" },
    { name: "Шрифт", option: 1, payload: [{ subFontFamily: "Verdana" }], spy: "onPatchSettings" },
  ])("select $name applies its value", async ({ name, option, payload, spy }) => {
    const user = userEvent.setup();
    const spies = renderPanel();
    await chooseOption(screen.getByRole("combobox", { name }), option, user);
    expect(spies[spy as keyof typeof spies]).toHaveBeenCalledWith(...payload);
  });

  it("lets the viewer choose how low-confidence sections are filtered", async () => {
    const user = userEvent.setup();
    const spies = renderPanel();
    await chooseOption(screen.getByRole("combobox", { name: "Фильтр глав" }), 1, user);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ sectionFilter: "percent" });
  });
});

describe("SettingsPanel screen modes", () => {
  it("offers the Windows loupe by default and lets the viewer choose MPV", async () => {
    const user = userEvent.setup();
    const spies = renderPanel();
    const select = screen.getByRole("combobox", { name: "Режим лупы" });
    expect(select.textContent).toContain("Нативная Windows");
    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "Шейдер MPV" }));
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ loupeMode: "shader" });
  });

  it("offers the off mode first in the loupe select", async () => {
    const user = userEvent.setup();
    const spies = renderPanel();
    await user.click(screen.getByRole("combobox", { name: "Режим лупы" }));
    const [first] = await screen.findAllByRole("option");
    const off = screen.getByRole("option", { name: "Выкл" });
    expect(first).toBe(off);
    await user.click(off);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ loupeMode: "off" });
  });

  it("switches the player mode", async () => {
    const user = userEvent.setup();
    const spies = renderPanel();
    await chooseOption(screen.getByRole("combobox", { name: "Режим плеера" }), 1, user);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ playerMode: "tv" });
  });

  it("keeps the cabinet and hides curvature in the normal mode", () => {
    renderPanel();
    expect(screen.queryByRole("combobox", { name: "Корпус" })).not.toBeNull();
    expect(screen.queryByRole("combobox", { name: "Кривизна" })).toBeNull();
  });

  it("shows cabinet and curvature for the television mode", () => {
    renderPanel({ ...DEFAULT_PLAYER_SETTINGS, playerMode: "tv" });
    expect(screen.queryByRole("combobox", { name: "Корпус" })).not.toBeNull();
    expect(screen.queryByRole("combobox", { name: "Кривизна" })).not.toBeNull();
  });

  it("shows the cabinet without curvature for the monitor mode", () => {
    renderPanel({ ...DEFAULT_PLAYER_SETTINGS, playerMode: "monitor" });
    expect(screen.queryByRole("combobox", { name: "Корпус" })).not.toBeNull();
    expect(screen.queryByRole("combobox", { name: "Кривизна" })).toBeNull();
  });

  it("applies cabinet and curvature selections", async () => {
    const user = userEvent.setup();
    const spies = renderPanel({ ...DEFAULT_PLAYER_SETTINGS, playerMode: "tv" });
    await chooseOption(screen.getByRole("combobox", { name: "Корпус" }), 2, user);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ cabinet: "wood" });
    await chooseOption(screen.getByRole("combobox", { name: "Кривизна" }), 2, user);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ crtCurvature: 0.07 });
  });

  it("turns the cabinet off again", async () => {
    const user = userEvent.setup();
    const spies = renderPanel({ ...DEFAULT_PLAYER_SETTINGS, cabinet: "wood" });
    await chooseOption(screen.getByRole("combobox", { name: "Корпус" }), 0, user);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ cabinet: "none" });
  });
});

describe("SettingsPanel sliders", () => {
  it.each([
    { name: "Яркость", key: "brightness", from: 100, expected: 101 },
    { name: "Контраст", key: "contrast", from: 100, expected: 101 },
    { name: "Насыщенность", key: "saturation", from: 100, expected: 101 },
    { name: "Оттенок", key: "hue", from: 0, expected: 1 },
    { name: "Размер", key: "subFontSize", from: 18, expected: 19 },
    { name: "Непрозрачность фона", key: "subBgOpacity", from: 0, expected: 1 },
    { name: "Плавный переход", key: "fadeSeconds", from: 0, expected: 1 },
  ])("slider $key steps on ArrowRight", ({ name, key, from, expected }) => {
    const spies = renderPanel({ ...DEFAULT_PLAYER_SETTINGS });
    expect(spies.onPatchSettings).not.toHaveBeenCalled();
    const slider = screen.getByRole("slider", { name });
    expect(slider.getAttribute("aria-valuenow")).toBe(String(from));
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(spies.onPatchSettings).toHaveBeenCalledTimes(1);
    expect(spies.onPatchSettings.mock.calls[0][0][key]).toBeCloseTo(expected, 10);
  });
});

describe("SettingsPanel checkboxes", () => {
  it("switches debanding immediately", async () => {
    const user = userEvent.setup();
    const spies = renderPanel();
    const checkbox = screen.getByRole("checkbox", { name: "Сгладить цветовые полосы" });
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    await user.click(checkbox);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ deband: true });
  });
  it("pauses the next episode by default and lets the viewer turn it off", async () => {
    const user = userEvent.setup();
    const spies = renderPanel();
    const checkbox = screen.getByRole("checkbox", { name: "Ставить следующий эпизод на паузу" });
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
    await user.click(checkbox);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ pauseNextEpisode: false });
  });

  it("lets the viewer turn pause on video click off", async () => {
    const user = userEvent.setup();
    const spies = renderPanel();
    const checkbox = screen.getByRole("checkbox", { name: "Пауза по клику на видео" });
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
    await user.click(checkbox);
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ pauseOnVideoClick: false });
  });

  it.each([
    { name: "Скрывать панели", payload: [true], spy: "onAutoHide", manual: false },
    {
      name: "Выровнять громкость",
      payload: [{ loudnorm: true }],
      spy: "onPatchSettings",
      manual: false,
    },
    { name: "Скрывать панели", payload: [true], spy: "onAutoHide", manual: true },
    {
      name: "Считать пик из контента",
      payload: [{ hdrComputePeak: true }],
      spy: "onPatchSettings",
      manual: true,
    },
    {
      name: "Выровнять громкость",
      payload: [{ loudnorm: true }],
      spy: "onPatchSettings",
      manual: true,
    },
  ])("checkbox $name toggles", async ({ name, payload, spy, manual }) => {
    const user = userEvent.setup();
    const spies = renderPanel(
      manual ? { ...DEFAULT_PLAYER_SETTINGS, toneMap: "manual" } : { ...DEFAULT_PLAYER_SETTINGS }
    );
    await user.click(screen.getByRole("checkbox", { name }));
    expect(spies[spy as keyof typeof spies]).toHaveBeenCalledWith(...payload);
  });
});

describe("SettingsPanel colors and reset", () => {
  it("applies picked subtitle colors", () => {
    const spies = renderPanel();
    const inputs = screen.getAllByDisplayValue(/^#[0-9a-fA-F]{6}$/);
    expect(inputs).toHaveLength(2);
    fireEvent.change(inputs[0], { target: { value: "#ff0000" } });
    fireEvent.change(inputs[1], { target: { value: "#00ff00" } });
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ subColor: "#ff0000" });
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ subBgColor: "#00ff00" });
  });

  it("resets to defaults", () => {
    const spies = renderPanel({ ...DEFAULT_PLAYER_SETTINGS, brightness: 150 });
    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ ...DEFAULT_PLAYER_SETTINGS });
  });
});

describe("SettingsPanel conditional HDR controls", () => {
  it("hides manual HDR controls in auto mode", () => {
    renderPanel({ ...DEFAULT_PLAYER_SETTINGS, toneMap: "auto" });
    expect(screen.queryByRole("slider", { name: /Пик дисплея/ })).toBeNull();
  });

  it("shows manual HDR controls and wires the peak slider", () => {
    const spies = renderPanel({ ...DEFAULT_PLAYER_SETTINGS, toneMap: "manual" });
    const peak = screen.getByRole("slider", { name: /Пик дисплея/ });
    fireEvent.keyDown(peak, { key: "ArrowRight" });
    expect(spies.onPatchSettings).toHaveBeenCalledWith({ targetPeak: 1050 });
  });
});

it("selects a preferred language and restores mpv automatic selection", async () => {
  const user = userEvent.setup();
  const spies = renderPanel();
  await user.click(screen.getByRole("combobox", { name: "Язык аудио" }));
  await user.click(await screen.findByRole("option", { name: "Японский" }));
  expect(spies.onPatchSettings).toHaveBeenCalledWith({ audioLanguage: "ja" });
  await user.click(screen.getByRole("combobox", { name: "Язык субтитров" }));
  await user.click(await screen.findByRole("option", { name: "Выбор mpv" }));
  expect(spies.onPatchSettings).toHaveBeenCalledWith({ subtitleLanguage: "" });
});
