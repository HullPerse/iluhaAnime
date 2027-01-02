import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TORRENT_FILES_POLL_MS } from "@/config/torrent/torrents.config";
import { useTorrentRouteFiles } from "@/hooks/torrent/file.queries.hook";
import { mockInvoke } from "@/tests/mocks";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

function file(index: number, overrides: Partial<TorrentFileInfo> = {}): TorrentFileInfo {
  return {
    index,
    name: `file-${index}.mkv`,
    size: 1000,
    progress_bytes: 0,
    completed: false,
    selected: true,
    priority: "normal",
    exists: false,
    on_disk_bytes: 0,
    ...overrides,
  };
}

let client: QueryClient;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  vi.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockInvoke.mockReset();
});

afterEach(() => {
  cleanup();
  client.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useTorrentRouteFiles", () => {
  it("loads full files only for expanded visible rows and polls active rows with lite merge", async () => {
    const fullFile = file(0, { exists: true, on_disk_bytes: 600 });
    const calls: { command: string; args?: Record<string, unknown> }[] = [];
    mockInvoke.mockImplementation((command: string, args?: Record<string, unknown>) => {
      calls.push({ command, args });

      if (command === "get_running_torrent_files") {
        return Promise.resolve([fullFile, file(1)]);
      }

      if (command === "get_running_torrent_files_batch") {
        return Promise.resolve([
          {
            id: 1,
            error: null,
            files: [file(0, { progress_bytes: 500, on_disk_bytes: 0 }), file(1)],
          },
        ]);
      }

      return Promise.resolve(null);
    });

    let pollIds = new Set([1]);
    const { result, rerender } = renderHook(
      () => useTorrentRouteFiles([1, 2], new Set([1]), pollIds),
      { wrapper },
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(calls.filter((call) => call.command === "get_running_torrent_files")).toHaveLength(1);
    expect(calls[0]?.args).toEqual({ id: 1 });
    expect(calls.some((call) => call.command === "get_running_torrent_files_batch")).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TORRENT_FILES_POLL_MS);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const batchCalls = calls.filter((call) => call.command === "get_running_torrent_files_batch");
    expect(batchCalls).toHaveLength(1);
    expect(batchCalls[0]?.args).toEqual({ ids: [1], lite: true });
    rerender();
    expect(result.current.files[1]?.[0]).toMatchObject({
      progress_bytes: 500,
      on_disk_bytes: 600,
    });
    const mergedFiles = result.current.files[1];

    rerender();
    expect(result.current.files[1]).toBe(mergedFiles);

    pollIds = new Set();
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls.filter((call) => call.command === "get_running_torrent_files")).toHaveLength(2);
  });
});
