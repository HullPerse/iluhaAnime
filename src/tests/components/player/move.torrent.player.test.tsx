import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import MoveTorrent from "@/routes/components/player/move.torrent.player";
import { patchSettings } from "@/store/settings.store";
import { mockInvoke } from "@/tests/mocks";
import type { PlayerTorrentMove } from "@/types/core/category";

const move: PlayerTorrentMove = {
  torrent: {
    type: "torrent",
    name: "Show",
    torrentId: 7,
    infoHash: "show",
    saveDir: "D:/Source",
    totalBytes: 2,
  },
  folder: "D:/Library",
};

beforeEach(() =>
  patchSettings({ language: "ru", modalAnimation: false, animateModalContent: false }),
);

describe("MoveTorrent", () => {
  it.each([false, true])("confirms the previewed destination with remove = %s", async (remove) => {
    mockInvoke.mockImplementation((command) =>
      Promise.resolve(command === "preview_player_torrent_move" ? "D:/Library/Show" : undefined),
    );
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MoveTorrent move={move} onClose={onClose} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("D:/Library/Show")).toBeTruthy();
    const checkbox = screen.getByRole("checkbox", { name: /Удалить торрент из вкладки/ });
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    expect(mockInvoke.mock.calls.some(([command]) => command === "move_player_torrent")).toBe(
      false,
    );

    if (remove) await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Перенести" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(mockInvoke).toHaveBeenCalledWith("move_player_torrent", {
      id: 7,
      infoHash: "show",
      folder: "D:/Library",
      destination: "D:/Library/Show",
      remove,
    });
  });

  it("disables the move when the destination already exists", async () => {
    mockInvoke.mockImplementation((command) =>
      command === "preview_player_torrent_move"
        ? Promise.reject(new Error("destination already exists"))
        : Promise.resolve(undefined),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MoveTorrent move={move} onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    const alert = await screen.findByRole("alert");

    expect(alert.textContent).toContain("destination already exists");
    expect(screen.getByRole("button", { name: "Перенести" }).hasAttribute("disabled")).toBe(true);
    expect(mockInvoke.mock.calls.some(([command]) => command === "move_player_torrent")).toBe(
      false,
    );
  });
});
