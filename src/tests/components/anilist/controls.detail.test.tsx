import { mockInvoke } from "@/tests/mocks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import AniListActionControls from "@/routes/components/anilist/detail/controls.detail";
import { patchSettings } from "@/store/settings.store";
import type { AniMedia } from "@/types/anilist/anilist";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mockInvoke,
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}));

const MEDIA_ID = 501;

const makeAnime = (): AniMedia => {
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
  };
};

const renderControls = (scoreFormat: string, score: number | null = null) => {
  const client = new QueryClient();

  return render(
    <QueryClientProvider client={client}>
      <AniListActionControls
        anime={makeAnime()}
        listEntry={{
          progress: 5,
          score,
          list_status: "COMPLETED",
          notes: null,
          custom_lists: [],
        }}
        scoreFormat={scoreFormat as "POINT_10"}
        isLoggedIn
      />
    </QueryClientProvider>,
  );
};

const saveButton = () => {
  return screen.getByRole("button", { name: "Сохранить" }) as HTMLButtonElement;
};

const renderEditable = (
  seed: { status: string; progress: number } | null,
  saved: unknown,
  onSaved: () => void,
) => {
  const client = new QueryClient();
  client.setQueryData(["anilist_data"], {
    user: { id: 7 },
    lists: [
      {
        name: "Watching",
        entries: seed
          ? [
              {
                media: { id: MEDIA_ID },
                progress: seed.progress,
                list_status: seed.status,
                score: null,
                notes: null,
                custom_lists: [],
              },
            ]
          : [],
      },
    ],
    favourites: [],
    people: { staff: [], characters: [] },
  });
  mockInvoke.mockImplementation((command: unknown) =>
    command === "save_anilist_entry" ? Promise.resolve(saved) : Promise.resolve(null),
  );
  render(
    <QueryClientProvider client={client}>
      <AniListActionControls
        anime={makeAnime()}
        listEntry={
          seed
            ? {
                progress: seed.progress,
                score: null,
                list_status: seed.status,
                notes: null,
                custom_lists: [],
              }
            : undefined
        }
        scoreFormat="POINT_10"
        isLoggedIn
        onSaved={onSaved}
      />
    </QueryClientProvider>,
  );

  return { client };
};

const cachedEntry = (client: QueryClient) => {
  const data = client.getQueryData(["anilist_data"]);

  if (!data) return null;
  const typed = data as {
    lists: {
      entries: { media: { id: number }; progress: number | null; list_status: string }[];
    }[];
  };

  for (const list of typed.lists) {
    const found = list.entries.find((entry) => entry.media.id === MEDIA_ID);

    if (found) return found;
  }

  return null;
};

afterEach(() => cleanup());

beforeEach(() => {
  patchSettings({ language: "ru" });
  mockInvoke.mockReset();
  mockInvoke.mockImplementation((command: unknown) =>
    command === "save_anilist_entry"
      ? Promise.resolve({ id: 1, status: null, progress: null, customLists: [] })
      : Promise.resolve(null),
  );
});

describe("AniListActionControls score formats", () => {
  it("offers a 0-100 field on the hundred point format", () => {
    renderControls("POINT_100");
    const input = screen.getByLabelText("Оценка:") as HTMLInputElement;
    expect(input.type).toBe("number");
    expect(input.max).toBe("100");
    expect(screen.getByText("/100")).toBeTruthy();
  });

  it("names the expected range for a hundred point score that is out of bounds", async () => {
    const user = userEvent.setup();
    renderControls("POINT_100");
    const input = screen.getByLabelText("Оценка:");
    await user.clear(input);
    await user.type(input, "101");
    expect(await screen.findByText("Нужно целое 0-100")).toBeTruthy();
    await user.click(saveButton());
    expect(mockInvoke).not.toHaveBeenCalledWith("save_anilist_entry", expect.anything());
  });

  it("blocks a fractional score on a whole number format", async () => {
    const user = userEvent.setup();
    renderControls("POINT_100");
    const input = screen.getByLabelText("Оценка:");
    await user.clear(input);
    await user.type(input, "5.5");
    expect(await screen.findByText("Нужно целое 0-100")).toBeTruthy();
    await user.click(saveButton());
    expect(mockInvoke).not.toHaveBeenCalledWith("save_anilist_entry", expect.anything());
  });

  it("clears the score by emptying the field and saves zero", async () => {
    const user = userEvent.setup();
    renderControls("POINT_100", 85);
    await user.clear(screen.getByLabelText("Оценка:"));
    expect(screen.queryByText(/Whole number/u)).toBeNull();
    await user.click(saveButton());
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, score: 0 }),
      ),
    );
  });

  it("picks a whole ten point score from a list instead of typing", () => {
    renderControls("POINT_10", 8);
    expect(screen.queryByLabelText("Оценка:")).toBeNull();
    expect(screen.getByText("8")).toBeTruthy();
  });

  it("keeps the entered decimal and saves it on a decimal format", async () => {
    const user = userEvent.setup();
    renderControls("POINT_10_DECIMAL", 8);
    const input = screen.getByLabelText("Оценка:") as HTMLInputElement;
    expect(input.step).toBe("0.1");
    await user.clear(input);
    await user.type(input, "5.5");
    expect(screen.queryByText(/0 to 10/u)).toBeNull();
    await user.click(saveButton());
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, score: 5.5 }),
      ),
    );
  });

  it("shows the smiley option instead of a field on the three point format", () => {
    renderControls("POINT_3", 3);
    expect(screen.queryByLabelText("Оценка:")).toBeNull();
    expect(screen.getByText(":)")).toBeTruthy();
  });

  it("saves the score of the hundred point format as entered", async () => {
    const user = userEvent.setup();
    renderControls("POINT_100", 85);
    expect((screen.getByLabelText("Оценка:") as HTMLInputElement).value).toBe("85");
    await user.click(saveButton());
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, score: 85 }),
      ),
    );
  });
});

describe("AniListActionControls save diagnostics", () => {
  it("shows the failure reason instead of a generic message", async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "save_anilist_entry") {
        return Promise.reject(new Error("429 Too Many Requests"));
      }

      return Promise.resolve(null);
    });
    renderControls("POINT_10");
    await user.click(saveButton());
    expect(await screen.findByText("Не удалось сохранить: 429 Too Many Requests")).toBeTruthy();
  });

  it("shows no error text on a successful save", async () => {
    const user = userEvent.setup();
    renderControls("POINT_10");
    await user.click(saveButton());
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID }),
      ),
    );
    expect(screen.queryByText(/Failed to save/u)).toBeNull();
  });
});

describe("AniListActionControls server response", () => {
  it("applies the server-normalized status instead of the draft", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const { client } = renderEditable(
      { status: "CURRENT", progress: 5 },
      { id: 1, status: "COMPLETED", progress: 28, customLists: [] },
      onSaved,
    );
    await user.click(saveButton());
    await waitFor(() => expect(cachedEntry(client)?.list_status).toBe("COMPLETED"));
    expect(cachedEntry(client)?.progress).toBe(28);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("skips the full refetch when the status is unchanged", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const { client } = renderEditable(
      { status: "CURRENT", progress: 5 },
      { id: 1, status: "CURRENT", progress: 6, customLists: [] },
      onSaved,
    );
    const progressInput = screen.getByLabelText("Прогресс:");
    await user.clear(progressInput);
    await user.type(progressInput, "6");
    await user.click(saveButton());
    await waitFor(() => expect(cachedEntry(client)?.progress).toBe(6));
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("starts a new entry with a dash status and blocks the save", () => {
    renderEditable(null, { id: 1, status: "CURRENT", progress: 1, customLists: [] }, vi.fn());
    const status = screen.getByRole("combobox", { name: "Статус:" });
    expect(status.textContent).toBe("-");
    expect(screen.getByText("Выберите статус, чтобы сохранить")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  it("shows a new entry before the save resolves and refetches afterwards", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    let resolveSave: ((value: unknown) => void) | undefined;
    const client = new QueryClient();
    client.setQueryData(["anilist_data"], {
      user: { id: 7 },
      lists: [{ name: "Запланировано", entries: [] }],
      favourites: [],
      people: { staff: [], characters: [] },
    });
    mockInvoke.mockImplementation((command: unknown) =>
      command === "save_anilist_entry"
        ? new Promise((resolve) => {
            resolveSave = resolve;
          })
        : Promise.resolve(null),
    );
    render(
      <QueryClientProvider client={client}>
        <AniListActionControls
          anime={makeAnime()}
          scoreFormat="POINT_10"
          isLoggedIn
          onSaved={onSaved}
        />
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole("combobox", { name: "Статус:" }));
    await user.click(await screen.findByRole("option", { name: "Запланировано" }));
    expect(screen.queryByText("Выберите статус, чтобы сохранить")).toBeNull();
    fireEvent.click(saveButton());
    expect(cachedEntry(client)?.list_status).toBe("PLANNING");
    await act(async () => {
      resolveSave?.({ id: 1, status: "PLANNING", progress: null, customLists: [] });
      await Promise.resolve();
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  });
});

describe("AniListActionControls entry fields", () => {
  it("sends repeat, dates and privacy flags with the save", async () => {
    const user = userEvent.setup();
    renderControls("POINT_10");
    await user.type(screen.getByLabelText("Повторы:"), "2");
    await user.type(screen.getByLabelText("Начато:"), "2023-05-02");
    await user.type(screen.getByLabelText("Завершено:"), "2024-03-09");
    await user.click(screen.getByRole("checkbox", { name: "Приватно" }));
    await user.click(saveButton());
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "save_anilist_entry",
        expect.objectContaining({
          mediaId: MEDIA_ID,
          repeat: 2,
          startedAt: "2023-05-02",
          completedAt: "2024-03-09",
          private: true,
        }),
      ),
    );
  });

  it("blocks the save on a malformed date", async () => {
    const user = userEvent.setup();
    renderControls("POINT_10");
    await user.type(screen.getByLabelText("Начато:"), "2023-02-30");
    await user.click(saveButton());
    expect(await screen.findByText("Даты в формате ГГГГ-ММ-ДД")).toBeTruthy();
    expect(mockInvoke).not.toHaveBeenCalledWith("save_anilist_entry", expect.anything());
  });

  it("omits untouched privacy flags for entries without flag data", async () => {
    const user = userEvent.setup();
    renderControls("POINT_10");
    await user.click(saveButton());
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("save_anilist_entry", expect.anything()),
    );
    const call = mockInvoke.mock.calls.find((args) => args[0] === "save_anilist_entry");
    expect(call?.[1]).toMatchObject({ mediaId: MEDIA_ID });
    expect(call?.[1] as Record<string, unknown>).not.toHaveProperty("private");
    expect(call?.[1] as Record<string, unknown>).not.toHaveProperty("hiddenFromStatusLists");
  });
});

describe("AniListActionControls delete", () => {
  const renderWithUser = () => {
    const client = new QueryClient();
    client.setQueryData(["anilist_data"], {
      user: { id: 7 },
      lists: [],
      favourites: [],
      people: { staff: [], characters: [] },
    });

    return render(
      <QueryClientProvider client={client}>
        <AniListActionControls
          anime={makeAnime()}
          listEntry={{
            progress: 5,
            score: null,
            list_status: "CURRENT",
            notes: null,
            custom_lists: [],
          }}
          scoreFormat="POINT_10"
          isLoggedIn
        />
      </QueryClientProvider>,
    );
  };

  it("deletes the entry with both id casings", async () => {
    const user = userEvent.setup();
    renderWithUser();
    await user.click(screen.getByRole("button", { name: "Удалить" }));
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "delete_anilist_entry",
        expect.objectContaining({ mediaId: MEDIA_ID, userId: 7 }),
      ),
    );
  });
});
