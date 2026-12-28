import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { EntryListInfo, EntryLookup } from "@/types/anilist/entries";
import AniListCard from "@/routes/components/anilist/card.anilist";
import { ProgressStepper } from "@/routes/components/anilist/stepper.anilist";
import { anilistProgOverride } from "@/store/anilist.progress.store";
import { patchSettings } from "@/store/settings.store";
import { themeAtoms } from "@/store/theme.store";
import type { AniMedia } from "@/types/anilist/anilist";

import { mockInvoke, mockOpenUrl, mockWriteText } from "@/tests/mocks";
import userEvent from "@testing-library/user-event";

vi.mock("@tauri-apps/api/core", async () => {
  const { mockInvoke } = await import("@/tests/mocks");

  return {
    invoke: mockInvoke,
    convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
  };
});

const MEDIA_ID = 501;

const makeMedia = (overrides: Partial<AniMedia> = {}): AniMedia => {
  return {
    id: MEDIA_ID,
    title: "Frieren",
    titles: ["Frieren"],
    episodes: 28,
    duration: 24,
    format: "TV",
    status: "FINISHED",
    score: null,
    genres: [],
    tags: [],
    description: null,
    cover_url: null,
    season: null,
    season_year: 2023,
    studios: [],
    next_episode: null,
    next_airing_at: null,
    start_date: null,
    end_date: null,
    popularity: null,
    favourites: null,
    rankings: [],
    relations: [],
    ...overrides,
  };
};

const makeEntry = (overrides: Partial<EntryListInfo> = {}): EntryListInfo => {
  return {
    list_status: "COMPLETED",
    progress: 20,
    score: null,
    created_at: null,
    updated_at: null,
    completed_at: null,
    started_at: null,
    notes: null,
    custom_lists: [],
    ...overrides,
  };
};

const makeLookup = (score: number | null, overrides: Partial<EntryListInfo> = {}): EntryLookup => {
  return new Map([[MEDIA_ID, makeEntry({ score, ...overrides })]]);
};

const renderCard = (scoreFormat: string, score: number | null) => {
  const client = new QueryClient();

  return render(
    <QueryClientProvider client={client}>
      <AniListCard
        item={makeMedia()}
        entryLookup={makeLookup(score)}
        isFavorite={false}
        scoreFormat={scoreFormat as "POINT_10"}
        onClick={vi.fn()}
      />
    </QueryClientProvider>,
  );
};

afterEach(() => {
  themeAtoms.currentTheme.set("win95");
  anilistProgOverride.reset();
  cleanup();
});

beforeEach(() => {
  mockInvoke.mockImplementation((command: unknown) =>
    command === "save_anilist_entry"
      ? Promise.resolve({ id: 1, status: null, progress: null, customLists: [] })
      : Promise.resolve(null),
  );
  patchSettings({ language: "ru" });
});

describe("AniListCard score badge", () => {
  it("shows the 100 point score with its denominator", () => {
    renderCard("POINT_100", 55);
    expect(screen.getByTitle("Моя оценка: 55/100")).toBeTruthy();
  });

  it("swaps the number for a smiley icon on the three point format", () => {
    renderCard("POINT_3", 3);
    const badge = screen.getByLabelText("Моя оценка: :)");
    expect(badge.querySelector("svg")).not.toBeNull();
    expect(badge.textContent).not.toMatch(/[0-9]/u);
  });
});

describe("ProgressStepper", () => {
  const renderWithData = () => {
    const client = new QueryClient();
    client.setQueryData(["anilist_data"], {
      user: { id: 7 },
      lists: [
        {
          name: "Completed",
          entries: [
            {
              media: makeMedia(),
              progress: 20,
              score: null,
              list_status: "COMPLETED",
              created_at: null,
              updated_at: null,
              completed_at: null,
              started_at: null,
              notes: null,
              repeat: null,
            },
          ],
        },
      ],
      favourites: [],
      people: { staff: [], characters: [] },
    });

    return render(
      <QueryClientProvider client={client}>
        <AniListCard
          item={makeMedia()}
          entryLookup={makeLookup(null)}
          isFavorite={false}
          scoreFormat="POINT_10"
          onClick={vi.fn()}
        />
      </QueryClientProvider>,
    );
  };

  it("debounces the save and shows loader then a checkmark", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      renderWithData();
      fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
      expect(vi.mocked(invoke)).not.toHaveBeenCalledWith("save_anilist_entry", expect.anything());
      expect(screen.getByRole("button", { name: "Посмотрена еще одна серия" })).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      expect(vi.mocked(invoke)).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, progress: 21, status: "COMPLETED" }),
      );
      expect(screen.getByLabelText("Прогресс сохранен")).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1500);
      });
      expect(screen.queryByLabelText("Прогресс сохранен")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("flushes the pending save on unmount", async () => {
    const { invoke } = await import("@tauri-apps/api/core");
    vi.mocked(invoke).mockClear();
    const view = renderWithData();
    fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
    view.unmount();
    await waitFor(() =>
      expect(vi.mocked(invoke)).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, progress: 21 }),
      ),
    );
  });
});

describe("ProgressStepper coalescing", () => {
  const { renderCoalescing, saveCalls } = logicPart1();

  it("adopts the server-normalized progress and status", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      vi.mocked(invoke).mockImplementation((command: unknown) => {
        if (command === "save_anilist_entry") {
          return Promise.resolve({ id: 1, status: "COMPLETED", progress: 28, customLists: [] });
        }

        return Promise.resolve(null);
      });
      const client = renderCoalescing();
      fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      const data = client.getQueryData<{
        lists: { entries: { progress: number; list_status: string }[] }[];
      }>(["anilist_data"]);
      expect(data?.lists[0].entries[0].progress).toBe(28);
      expect(data?.lists[0].entries[0].list_status).toBe("COMPLETED");
      expect(anilistProgOverride.get(MEDIA_ID)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a newer click when an older save fails", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      const pending: ((value: unknown) => void)[] = [];
      const rejecters: ((reason?: unknown) => void)[] = [];
      vi.mocked(invoke).mockImplementation((command: unknown) => {
        if (command !== "save_anilist_entry") return Promise.resolve(null);

        return new Promise((resolve, reject) => {
          pending.push(resolve);
          rejecters.push(reject);
        });
      });
      const client = renderCoalescing();
      const plus = screen.getByRole("button", { name: "Посмотрена еще одна серия" });
      fireEvent.click(plus);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      expect(pending.length).toBe(1);
      fireEvent.click(plus);
      expect(screen.getByText("22/28")).toBeTruthy();
      await act(async () => {
        rejecters[0]?.(new Error("429 Too Many Requests"));
        await Promise.resolve();
      });
      expect(screen.getByText("22/28")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Повторить" })).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      expect(pending.length).toBe(2);
      await act(async () => {
        pending[1]?.({ id: 1, status: "CURRENT", progress: 22, customLists: [] });
        await Promise.resolve();
      });
      const data = client.getQueryData<{ lists: { entries: { progress: number }[] }[] }>([
        "anilist_data",
      ]);
      expect(data?.lists[0].entries[0].progress).toBe(22);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rolls back to the confirmed value and retries on failure", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      vi.mocked(invoke).mockRejectedValueOnce(new Error("429 Too Many Requests"));
      const client = renderCoalescing();
      fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      expect(screen.getByRole("button", { name: "Повторить" })).toBeTruthy();
      const data = client.getQueryData<{ lists: { entries: { progress: number }[] }[] }>([
        "anilist_data",
      ]);
      expect(data?.lists[0].entries[0].progress).toBe(20);
      fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      const calls = saveCalls(vi.mocked(invoke));
      expect(calls.length).toBe(2);
      expect(calls[1]?.[1]).toEqual(expect.objectContaining({ mediaId: MEDIA_ID, progress: 21 }));
      expect(screen.queryByRole("button", { name: "Повторить" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ProgressStepper completion", () => {
  const renderProgress = (status: string, initialProgress: number) => {
    const client = new QueryClient();
    client.setQueryData(["anilist_data"], {
      user: { id: 7 },
      lists: [
        {
          name: "Watching",
          entries: [
            {
              media: makeMedia(),
              progress: initialProgress,
              score: null,
              list_status: status,
              created_at: null,
              updated_at: null,
              completed_at: null,
              started_at: null,
              notes: null,
              repeat: null,
              custom_lists: [],
            },
          ],
        },
      ],
      favourites: [],
      people: { staff: [], characters: [] },
    });
    render(
      <QueryClientProvider client={client}>
        <AniListCard
          item={makeMedia()}
          entryLookup={makeLookup(null, { list_status: status, progress: initialProgress })}
          isFavorite={false}
          scoreFormat="POINT_10"
          onClick={vi.fn()}
        />
      </QueryClientProvider>,
    );

    return client;
  };

  it("shows completed immediately and sends it with the final episode", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      vi.mocked(invoke).mockImplementation((command: unknown) =>
        command === "save_anilist_entry"
          ? Promise.resolve({ id: 1, status: "COMPLETED", progress: 28, customLists: [] })
          : Promise.resolve(null),
      );
      const client = renderProgress("CURRENT", 27);
      const invalidate = vi.spyOn(client, "invalidateQueries");
      fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
      expect(screen.getByTitle("Просмотрено")).toBeTruthy();
      expect(screen.getByText("28/28")).toBeTruthy();
      expect(vi.mocked(invoke)).not.toHaveBeenCalledWith("save_anilist_entry", expect.anything());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      const calls = vi.mocked(invoke).mock.calls.filter((call) => call[0] === "save_anilist_entry");
      expect(calls.length).toBe(1);
      expect(calls[0]?.[1]).toEqual(expect.objectContaining({ progress: 28, status: "COMPLETED" }));
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["anilist_data"] });
      const data = client.getQueryData<{ lists: { entries: { list_status: string }[] }[] }>([
        "anilist_data",
      ]);
      expect(data?.lists[0].entries[0].list_status).toBe("COMPLETED");
      expect(anilistProgOverride.get(MEDIA_ID)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the current status before the final episode", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      const client = renderProgress("CURRENT", 20);
      const invalidate = vi.spyOn(client, "invalidateQueries");
      fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
      expect(screen.getByTitle("Смотрю")).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      const calls = vi.mocked(invoke).mock.calls.filter((call) => call[0] === "save_anilist_entry");
      expect(calls[0]?.[1]).toEqual(expect.objectContaining({ progress: 21, status: "CURRENT" }));
      expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["anilist_data"] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops the optimistic completion when the save fails", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockRejectedValueOnce(new Error("429 Too Many Requests"));
      renderProgress("CURRENT", 27);
      fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
      expect(screen.getByTitle("Просмотрено")).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      expect(screen.getByRole("button", { name: "Повторить" })).toBeTruthy();
      expect(screen.getByTitle("Смотрю")).toBeTruthy();
      expect(screen.getByText("27/28")).toBeTruthy();
      expect(anilistProgOverride.get(MEDIA_ID)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not complete an entry with an unknown episode total", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ProgressStepper
            media={{ id: MEDIA_ID, episodes: null }}
            entry={makeEntry({ list_status: "CURRENT", progress: 5 })}
            progress={5}
          />
        </QueryClientProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Посмотрена еще одна серия" }));
      expect(anilistProgOverride.get(MEDIA_ID)?.status ?? null).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      const calls = vi.mocked(invoke).mock.calls.filter((call) => call[0] === "save_anilist_entry");
      expect(calls[0]?.[1]).toEqual(expect.objectContaining({ progress: 6, status: "CURRENT" }));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("AniListCard short meta", () => {
  const renderReleasing = () => {
    const client = new QueryClient();

    return render(
      <QueryClientProvider client={client}>
        <AniListCard
          item={makeMedia({ status: "RELEASING", next_episode: 5 })}
          entryLookup={makeLookup(null)}
          isFavorite={false}
          scoreFormat="POINT_10"
          onClick={vi.fn()}
        />
      </QueryClientProvider>,
    );
  };

  it("shows the aired count on full meta themes", () => {
    renderReleasing();
    expect(screen.getByText("4/28")).toBeTruthy();
    expect(screen.getByText("20/28")).toBeTruthy();
  });

  it("hides the aired count but keeps progress on short meta themes", () => {
    themeAtoms.currentTheme.set("terminal");
    renderReleasing();
    expect(screen.queryByText("4/28")).toBeNull();
    expect(screen.getByText("20/28")).toBeTruthy();
  });
});

it("renders manga chapter progress through the shared AniList card", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AniListCard
        item={makeMedia({ media_type: "MANGA", chapters: 100, episodes: null })}
        entryLookup={makeLookup(null)}
        isFavorite={false}
        onClick={vi.fn()}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText("20/100")).toBeTruthy();
});

describe("AniList card context menu", () => {
  function renderMenu(manga = false, signedIn = true, scoreFormat = "POINT_10") {
    patchSettings({ modalAnimation: false, animateModalContent: false });
    mockOpenUrl.mockResolvedValue(undefined);
    mockWriteText.mockResolvedValue(undefined);
    const client = new QueryClient();
    const media = makeMedia(manga ? { media_type: "MANGA", chapters: 30, episodes: null } : {});
    const ownEntry = {
      ...makeEntry({
        list_status: "CURRENT",
        progress: 5,
        score: 8,
        notes: "mine",
        custom_lists: ["Mine"],
      }),
      media,
      progress_volumes: 2,
    };
    const lists = [{ name: "Watching", entries: [ownEntry] }];
    client.setQueryData(["anilist_data"], {
      user: signedIn ? { id: 7, score_format: scoreFormat } : null,
      lists: manga ? [] : lists,
      favourites: [],
      people: { staff: [], characters: [] },
    });

    if (manga) client.setQueryData(["anilist_data", "MANGA", "lists", 7], lists);
    const onOpen = vi.fn();
    render(
      <QueryClientProvider client={client}>
        <AniListCard
          item={media}
          entryLookup={makeLookup(3, { list_status: "PAUSED", progress: 20, notes: "friend" })}
          isFavorite={false}
          onClick={onOpen}
        />
      </QueryClientProvider>,
    );
    const card = screen.getByRole("button", { name: media.title });
    fireEvent.contextMenu(card);

    return { client, onOpen };
  }

  it("sets the signed-in user's status and preserves their progress, score and notes when viewing a friend's card", async () => {
    mockInvoke.mockImplementation(async (command: unknown) => {
      if (command === "save_anilist_entry") {
        return { id: 1, status: "PAUSED", progress: 5, customLists: ["Mine"] };
      }

      if (command === "get_anilist_custom_lists") return ["Mine"];

      return null;
    });
    const { onOpen } = renderMenu();
    expect(onOpen).not.toHaveBeenCalled();
    await userEvent.hover(await screen.findByRole("menuitem", { name: "Статус" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "На паузе" }));
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({
          mediaId: MEDIA_ID,
          mediaType: "ANIME",
          status: "PAUSED",
          progress: 5,
          score: 8,
          notes: "mine",
          customLists: ["Mine"],
        }),
      ),
    );
  });

  it("uses chapter progress and the manga website for AniList manga", async () => {
    mockInvoke.mockImplementation(async (command: unknown) => {
      if (command === "save_anilist_entry") {
        return { id: 1, status: "CURRENT", progress: 6, customLists: ["Mine"] };
      }

      if (command === "get_anilist_custom_lists") return ["Mine"];

      return null;
    });
    renderMenu(true);
    expect(await screen.findByRole("menuitem", { name: "Найти во вкладке Манга" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Найти торренты" })).toBeNull();
    await userEvent.hover(screen.getByRole("menuitem", { name: "Прогресс" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "+1 глава" }));
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({
          mediaId: MEDIA_ID,
          mediaType: "MANGA",
          progress: 6,
          progressVolumes: 2,
        }),
      ),
    );
    fireEvent.contextMenu(screen.getByRole("button", { name: "Frieren" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Открыть на сайте" }));
    expect(mockOpenUrl).toHaveBeenCalledWith(`https://anilist.co/manga/${MEDIA_ID}`);
  });

  it("uses the account's numeric score format in the value editor", async () => {
    mockInvoke.mockImplementation(async (command: unknown) => {
      if (command === "save_anilist_entry") {
        return { id: 1, status: "CURRENT", progress: 5, customLists: ["Mine"] };
      }

      if (command === "get_anilist_custom_lists") return ["Mine"];

      return null;
    });
    renderMenu(false, true, "POINT_100");
    await userEvent.hover(await screen.findByRole("menuitem", { name: "Оценка" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Установить оценку..." }));
    const input = await screen.findByRole("spinbutton", { name: "Значение" });
    fireEvent.change(input, { target: { value: "73" } });
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, score: 73, progress: 5, notes: "mine" }),
      ),
    );
  });

  it("requires confirmation before removing the signed-in user's list entry", async () => {
    mockInvoke.mockImplementation(async (command: unknown) => {
      if (command === "delete_anilist_entry") return true;

      if (command === "get_anilist_custom_lists") return [];

      return null;
    });
    renderMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Удалить из списка" }));
    const cancel = await screen.findByRole("button", { name: "Отмена" });
    expect(mockInvoke).not.toHaveBeenCalledWith("delete_anilist_entry", expect.anything());
    await userEvent.click(cancel);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Frieren" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Удалить из списка" }));
    await userEvent.click(await screen.findByRole("button", { name: "Удалить" }));
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "delete_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, userId: 7 }),
      ),
    );
  });

  it("offers copying and opening to guests while disabling account changes", async () => {
    const { onOpen } = renderMenu(false, false);
    const status = await screen.findByRole("menuitem", { name: "Статус" });
    expect(Object.hasOwn(status.dataset, "disabled")).toBe(true);
    await userEvent.hover(screen.getByRole("menuitem", { name: "Копировать" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Название" }));
    expect(mockWriteText).toHaveBeenCalledWith("Frieren");
    fireEvent.contextMenu(screen.getByRole("button", { name: "Frieren" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Открыть" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

function logicPart1() {
  const renderCoalescing = () => {
    const client = new QueryClient();
    client.setQueryData(["anilist_data"], {
      user: { id: 7 },
      lists: [
        {
          name: "Completed",
          entries: [
            {
              media: makeMedia(),
              progress: 20,
              score: null,
              list_status: "CURRENT",
              created_at: null,
              updated_at: null,
              completed_at: null,
              started_at: null,
              notes: null,
              repeat: null,
            },
          ],
        },
      ],
      favourites: [],
      people: { staff: [], characters: [] },
    });
    render(
      <QueryClientProvider client={client}>
        <AniListCard
          item={makeMedia()}
          entryLookup={makeLookup(null)}
          isFavorite={false}
          scoreFormat="POINT_10"
          onClick={vi.fn()}
        />
      </QueryClientProvider>,
    );

    return client;
  };

  const saveCalls = (invoke: ReturnType<typeof vi.fn>) => {
    return invoke.mock.calls.filter((call) => call[0] === "save_anilist_entry");
  };

  it("applies rapid clicks instantly and syncs the trailing target once", async () => {
    vi.useFakeTimers();

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      vi.mocked(invoke).mockClear();
      const client = renderCoalescing();
      const plus = screen.getByRole("button", { name: "Посмотрена еще одна серия" });
      fireEvent.click(plus);
      fireEvent.click(plus);
      fireEvent.click(plus);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      const calls = saveCalls(vi.mocked(invoke));
      expect(calls.length).toBe(1);
      expect(calls[0]?.[1]).toEqual(expect.objectContaining({ mediaId: MEDIA_ID, progress: 23 }));
      const data = client.getQueryData<{ lists: { entries: { progress: number }[] }[] }>([
        "anilist_data",
      ]);
      expect(data?.lists[0].entries[0].progress).toBe(23);
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves the shown progress on click before the cache is written", async () => {
    vi.useFakeTimers();

    try {
      const client = renderCoalescing();
      const plus = screen.getByRole("button", { name: "Посмотрена еще одна серия" });
      fireEvent.click(plus);
      fireEvent.click(plus);
      expect(screen.getByText("22/28")).toBeTruthy();
      const before = client.getQueryData<{ lists: { entries: { progress: number }[] }[] }>([
        "anilist_data",
      ]);
      expect(before?.lists[0].entries[0].progress).toBe(20);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(650);
      });
      const after = client.getQueryData<{ lists: { entries: { progress: number }[] }[] }>([
        "anilist_data",
      ]);
      expect(after?.lists[0].entries[0].progress).toBe(22);
    } finally {
      vi.useRealTimers();
    }
  });

  return { renderCoalescing, saveCalls };
}
