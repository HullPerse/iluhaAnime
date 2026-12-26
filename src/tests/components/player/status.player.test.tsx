import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import PlayerStatus from "@/routes/components/player/media/status.player";
import { patchSettings } from "@/store/settings.store";

const baseProps = {
  visible: true,
  finished: false,
  eofPaused: false,
  failed: false,
  loading: false,
  hasNext: false,
  streaming: false,
  onRestart: () => undefined,
  onRetry: () => undefined,
  onNext: () => undefined,
  onClose: () => undefined,
};

beforeEach(() => {
  patchSettings({ language: "ru" });
});

afterEach(() => {
  cleanup();
});

describe("PlayerStatus", () => {
  it("hides the finished overlay while a file is loading", () => {
    render(<PlayerStatus {...baseProps} finished loading hasNext />);

    expect(screen.queryByText("Воспроизведение завершено")).toBeNull();
  });

  it("still shows the failed overlay while a file is loading", () => {
    render(<PlayerStatus {...baseProps} failed loading />);

    expect(screen.getByText("Ошибка воспроизведения")).toBeDefined();
  });
});
