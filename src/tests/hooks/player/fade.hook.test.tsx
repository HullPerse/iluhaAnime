import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePlayerFade } from "@/hooks/player/fade.hook";
import { usePlayerSettingsSync } from "@/hooks/player/settingsSync.hook";
import { mockInvoke } from "@/tests/mocks";
import { patchPlayerSettings, playbackAtoms, playerAtoms } from "@/store/player.store";

afterEach(() => {
  cleanup();
  playbackAtoms.hasFile.set(false);
  patchPlayerSettings({ fadeSeconds: 0, loudnorm: false });
  mockInvoke.mockClear();
  vi.useRealTimers();
});

it("updates the complete chain when duration, slider, loudnorm or next availability changes", async () => {
  playbackAtoms.path.set("/fade/chain.mkv");
  playbackAtoms.hasFile.set(true);
  playbackAtoms.duration.set(100);
  playerAtoms.eofMode.set("next");
  patchPlayerSettings({ fadeSeconds: 4, loudnorm: false });
  const { rerender } = renderHook(
    ({ next }) => {
      usePlayerSettingsSync();
      usePlayerFade(next);
    },
    { initialProps: { next: true } }
  );
  const chain = () =>
    mockInvoke.mock.calls
      .filter(([name, args]) => name === "player_set_property" && args?.name === "af")
      .at(-1)?.[1]?.value;
  await waitFor(() => expect(chain()).toBe("afade=t=in:st=0:d=4,afade=t=out:st=96:d=4"));
  vi.useFakeTimers();
  act(() => patchPlayerSettings({ fadeSeconds: 8, loudnorm: true }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  expect(chain()).toBe("loudnorm,afade=t=in:st=0:d=8,afade=t=out:st=92:d=8");
  rerender({ next: false });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  expect(chain()).toBe("loudnorm,afade=t=in:st=0:d=8");
  act(() => patchPlayerSettings({ fadeSeconds: 0 }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  expect(chain()).toBe("loudnorm");
});
