import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import PlayerSlimBar from "@/routes/components/player/media/slim.player";
import { playbackAtoms } from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";

const props = (paused: boolean) => {
  return {
    paused,
    hasFile: true,
    duration: 1421,
    chapters: [],
    seekTarget: null,
    onPlayPause: vi.fn(),
    onScrub: vi.fn(),
    onCommitSeek: vi.fn(),
  };
};

beforeEach(() => {
  patchSettings({ language: "ru" });
  playbackAtoms.timePos.set(754);
});

afterEach(() => {
  cleanup();
});

describe("PlayerSlimBar", () => {
  it("fires the play/pause action from the single button", () => {
    const paused = props(true);
    render(<PlayerSlimBar {...paused} />);
    fireEvent.click(screen.getByRole("button", { name: "Воспроизведение / пауза" }));
    expect(paused.onPlayPause).toHaveBeenCalledTimes(1);
  });

  it("disables the button while no file is loaded", () => {
    render(<PlayerSlimBar {...props(true)} hasFile={false} />);
    const button = screen.getByRole("button", { name: "Воспроизведение / пауза" });
    expect(button.hasAttribute("disabled")).toBe(true);
  });
});
