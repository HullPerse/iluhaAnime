import { mockInvoke } from "@/tests/mocks";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mockInvoke,
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}));

import { createMediaSignalStore } from "@/store/media.store";

function memoryStorage(backing = new Map<string, string>()): Storage {
  return {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
    clear: () => backing.clear(),
    key: (index: number) => [...backing.keys()][index] ?? null,
    get length() {
      return backing.size;
    },
  };
}

describe("media entries", () => {
  it("preserves disabled subtitles and old numeric choices across persistence upgrades", () => {
    const backing = new Map<string, string>([
      [
        "iluha.v1.media",
        JSON.stringify({
          f: 1,
          store: "media",
          sv: 0,
          data: { entries: [{ path: "/b.mkv", subtitleTrack: 3 }] },
        }),
      ],
    ]);
    const storage = memoryStorage(backing);
    const store = createMediaSignalStore({ getStorage: () => storage });
    store.setTrack("/a.mkv", "sub", "no");
    store.persistor.flush();
    expect(backing.get("iluha.v1.media")).toContain('"sv":1');
    const restored = createMediaSignalStore({ getStorage: () => storage });
    expect(restored.getEntry("/a.mkv")?.subtitleTrack).toBe("no");
    expect(restored.getEntry("/b.mkv")?.subtitleTrack).toBe(3);
  });
  it("starts empty without storage", () => {
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });
    expect(store.getEntry("/a.mkv")).toBeUndefined();
  });

  it("touches entries to the front on position updates", () => {
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });
    store.setPosition("/a.mkv", 10, 100);
    store.setPosition("/b.mkv", 5, 50);
    store.setPosition("/a.mkv", 20, 100);
    expect(store.entries.get().map((entry) => entry.path)).toEqual(["/a.mkv", "/b.mkv"]);
    expect(store.getEntry("/a.mkv")?.position).toBe(20);
  });

  it("patches tracks and offsets per path", () => {
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });
    store.setTrack("/a.mkv", "audio", 2, "audio:rus");
    store.setSubOffset("/a.mkv", 0.5);
    store.setAudioOffset("/a.mkv", -0.25);
    expect(store.getEntry("/a.mkv")).toMatchObject({
      audioTrack: 2,
      audioTrackKey: "audio:rus",
      subOffset: 0.5,
      audioOffset: -0.25,
    });
  });

  it("clears all entries", () => {
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });
    store.setPosition("/a.mkv", 1, 10);
    store.clearEntries();
    expect(store.entries.get()).toEqual([]);
  });

  it("hydrates from the backend and keeps local track choices", async () => {
    mockInvoke.mockReset();
    mockInvoke.mockResolvedValue({
      position: 30,
      duration: 90,
      subDelay: 1,
      audioDelay: 2,
      updatedAt: 1,
    });
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });
    store.setTrack("/a.mkv", "sub", 3);
    const merged = await store.hydrate("/a.mkv");
    expect(merged).toMatchObject({ position: 30, duration: 90, subOffset: 1, subtitleTrack: 3 });
  });

  it("returns the local entry when the backend has nothing", async () => {
    mockInvoke.mockReset();
    mockInvoke.mockResolvedValue(null);
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });
    store.setPosition("/a.mkv", 7, 70);
    await expect(store.hydrate("/a.mkv")).resolves.toMatchObject({ position: 7 });
  });

  it("keeps the backend position when a live tick lands mid-hydrate", async () => {
    mockInvoke.mockReset();
    let releaseBackend!: (value: unknown) => void;
    const gate = new Promise<unknown>((resolve) => {
      releaseBackend = resolve;
    });
    mockInvoke.mockReturnValueOnce(gate);
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });
    const pending = store.hydrate("/a.mkv");
    store.setPosition("/a.mkv", 42, 100);
    releaseBackend({ position: 10, duration: 100, subDelay: 0, audioDelay: 0, updatedAt: 1 });
    const merged = await pending;
    expect(merged?.position).toBe(10);
    expect(store.getEntry("/a.mkv")?.position).toBe(10);
  });

  it("keeps the latest value under rapid position ticks", () => {
    const store = createMediaSignalStore({ getStorage: () => memoryStorage() });

    for (let i = 0; i < 500; i++) store.setPosition("/a.mkv", i, 1000);
    expect(store.getEntry("/a.mkv")?.position).toBe(499);
    expect(store.entries.get()).toHaveLength(1);
  });

  it("adopts the legacy mediaState envelope once", () => {
    const backing = new Map<string, string>([
      ["mediaState", JSON.stringify({ state: { entries: [{ path: "/a.mkv", position: 5 }] } })],
    ]);
    const store = createMediaSignalStore({ getStorage: () => memoryStorage(backing) });
    expect(store.getEntry("/a.mkv")?.position).toBe(5);
    expect(backing.has("iluha.v1.media")).toBe(true);
    expect(backing.has("mediaState")).toBe(false);
  });
});
