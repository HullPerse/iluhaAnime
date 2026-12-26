import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { unifiedIndexApi } from "@/api/unifiedIndex.api";
import { useSuggestions } from "@/hooks/search/suggestion.hook";
import { suggestionPoolSize } from "@/lib/core/anilist/rank.utils";

const POOL = suggestionPoolSize(8);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(unifiedIndexApi, "searchUnifiedIndex").mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe("useSuggestions", () => {
  it("does not query the backend until the debounce settles", () => {
    const spy = vi.mocked(unifiedIndexApi.searchUnifiedIndex);
    const { rerender } = renderHook(({ query }) => useSuggestions(query, "anilist", 8), {
      initialProps: { query: "" },
    });
    rerender({ query: "frie" });
    expect(spy).not.toHaveBeenCalled();
    advance(150);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith("frie", "anilist", POOL);
  });

  it("coalesces rapid keystrokes into a single backend call", () => {
    const spy = vi.mocked(unifiedIndexApi.searchUnifiedIndex);
    const { rerender } = renderHook(({ query }) => useSuggestions(query, "anilist", 8), {
      initialProps: { query: "" },
    });
    rerender({ query: "fr" });
    rerender({ query: "fri" });
    rerender({ query: "frie" });
    expect(spy).not.toHaveBeenCalled();
    advance(150);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith("frie", "anilist", POOL);
  });

  it("skips one-character queries", () => {
    const spy = vi.mocked(unifiedIndexApi.searchUnifiedIndex);
    const { result, rerender } = renderHook(({ query }) => useSuggestions(query, "anilist", 8), {
      initialProps: { query: "" },
    });
    rerender({ query: "f" });
    advance(500);
    expect(spy).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);
  });
});
