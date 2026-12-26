import { mockInvoke, mockOpenPath } from "@/tests/mocks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TorrentHeader } from "@/routes/components/torrent/sections/header.sections";
import { patchSettings } from "@/store/settings.store";
import type { TorrentInfo } from "@/types/torrent/torrent";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mockInvoke,
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openPath: mockOpenPath,
}));

const SEQUENTIAL_NAME = /Последовательная загрузка/;

const info = (overrides: Partial<TorrentInfo> = {}): TorrentInfo => {
  return {
    download_order: [],
    download_speed: 0,
    error: null,
    eta_secs: null,
    finished: false,
    id: 1,
    info_hash: "hash-1",
    missing_files: false,
    external_changes: false,
    external_changed_files: [],
    name: "Test",
    peers_connected: 0,
    progress: 0,
    progress_bytes: 0,
    save_dir: "",
    sequential_download: false,
    sequential_file: null,
    share_ratio: 0,
    state: "live",
    total_bytes: 1000,
    upload_speed: 0,
    uploaded_bytes: 0,
    ...overrides,
  };
};

const renderHeader = (item: TorrentInfo, onSetSequential = vi.fn()) => {
  const client = new QueryClient();

  return {
    onSetSequential,
    view: render(
      <QueryClientProvider client={client}>
        <TorrentHeader
          item={item}
          selected={false}
          onSelectChange={() => {}}
          isLive
          isPaused={false}
          busy={false}
          queue={null}
          onPause={() => {}}
          onResume={() => {}}
          onSeedChange={() => {}}
          onSetSequential={onSetSequential}
          onRecheck={() => {}}
          onPeers={() => {}}
          onDelete={() => {}}
        />
      </QueryClientProvider>
    ),
  };
};

afterEach(() => cleanup());

beforeEach(() => {
  mockInvoke.mockResolvedValue(null);
  patchSettings({ language: "ru" });
});

describe("TorrentHeader sequential toggle", () => {
  it("shows no icon when off and a check when on", () => {
    const off = renderHeader(info({ sequential_download: false }));
    const offButton = screen.getByRole("button", { name: SEQUENTIAL_NAME });
    expect(offButton.querySelector("svg")).toBeNull();
    off.view.unmount();
    cleanup();

    renderHeader(info({ sequential_download: true }));
    const onButton = screen.getByRole("button", { name: SEQUENTIAL_NAME });
    expect(onButton.querySelector("svg")).not.toBeNull();
  });

  it("calls onSetSequential with the negated value", async () => {
    const user = userEvent.setup();
    const onSetSequential = vi.fn();
    const { view } = renderHeader(info({ sequential_download: false }), onSetSequential);
    await user.click(screen.getByRole("button", { name: SEQUENTIAL_NAME }));
    expect(onSetSequential).toHaveBeenCalledWith(true);
    view.unmount();
    cleanup();

    const second = vi.fn();
    renderHeader(info({ sequential_download: true }), second);
    await user.click(screen.getByRole("button", { name: SEQUENTIAL_NAME }));
    expect(second).toHaveBeenCalledWith(false);
  });
});

describe("TorrentHeader rename", () => {
  it("opens the editor on a name click and closes it on Escape", async () => {
    const user = userEvent.setup();
    const { invoke } = await import("@tauri-apps/api/core");
    const invokeMock = vi.mocked(invoke);
    invokeMock.mockClear();
    renderHeader(info({ name: "Old Name" }));
    await user.click(screen.getByRole("button", { name: "Old Name" }));
    expect((screen.getByLabelText("Переименовать торрент и папку") as HTMLInputElement).value).toBe(
      "Old Name"
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("Переименовать торрент и папку")).toBeNull();
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("sends the trimmed alias on Enter", async () => {
    const user = userEvent.setup();
    const { invoke } = await import("@tauri-apps/api/core");
    const invokeMock = vi.mocked(invoke);
    invokeMock.mockClear();
    renderHeader(info({ name: "Old Name" }));
    await user.click(screen.getByRole("button", { name: "Old Name" }));
    const input = screen.getByLabelText("Переименовать торрент и папку");
    await user.clear(input);
    await user.type(input, "  New Name  ");
    await user.keyboard("{Enter}");
    expect(invokeMock).toHaveBeenCalledWith(
      "set_torrent_alias",
      expect.objectContaining({ id: 1, alias: "New Name" })
    );
  });
});
