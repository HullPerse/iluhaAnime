import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import AlbumCards from "@/routes/components/collection/album/view.album";
import { VirtualCardGrid } from "@/routes/components/collection/album/virtualGrid.album";
import {
  resetCardsStore,
  setCardsBinderPage,
  setCardsKind,
  setCardsRarity,
  setCardsSort,
} from "@/store/cards.store";

import { makeCollectionItem, makeCollectionPage } from "@/tests/fixtures/cards/cards.fixture";
import { mockInvoke } from "@/tests/mocks";
import { renderWithCardsClient } from "@/tests/components/collection/render.cards";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        start: index * 280,
        size: 280,
      })),
    getTotalSize: () => count * 280,
    measure: () => {},
    measureElement: () => {},
  }),
}));

function lastCollectionArgs(): Record<string, unknown> | undefined {
  const calls = mockInvoke.mock.calls.filter((call) => call[0] === "cards_collection");

  return calls.at(-1)?.[1] as Record<string, unknown> | undefined;
}

async function enableInfiniteScroll() {
  fireEvent.click(screen.getByRole("button", { name: "Ещё действия" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Бесконечный скролл" }));
}

beforeEach(() => {
  mockInvoke.mockImplementation((command: unknown, args: unknown) => {
    if (command === "cards_gallery") {
      return Promise.resolve({ images: [], preferredUrl: null });
    }

    if (command === "cards_collection") {
      const request = args as { page?: number; pageSize?: number } | undefined;
      const page = request?.page ?? 1;
      const pageSize = request?.pageSize ?? 24;

      return Promise.resolve(
        makeCollectionPage({
          total: 48,
          page,
          pageSize,
          items: [
            makeCollectionItem({
              entityId: 45_627 + page - 1,
              title: page === 1 ? "Levi" : `Levi ${page}`,
              rarity: "common",
              variant: "normal",
            }),
          ],
        })
      );
    }

    return Promise.resolve(null);
  });
});

afterEach(() => {
  resetCardsStore();
  cleanup();
});

describe("collection album", () => {
  it("keeps virtual cards mounted when their order changes within a row", () => {
    const first = makeCollectionItem({ entityId: 1, title: "First card" });
    const second = makeCollectionItem({ entityId: 2, title: "Second card" });
    const original = [first, second];
    const scrollRef = createRef<HTMLDivElement>();
    const onOpen = vi.fn();
    const onLoadMore = vi.fn();
    const grid = (cards: typeof original) => (
      <VirtualCardGrid
        cards={cards}
        total={2}
        scrollRef={scrollRef}
        hasNextPage={false}
        isFetchingNextPage={false}
        onLoadMore={onLoadMore}
        resetKey="same"
        onOpen={onOpen}
      />
    );
    const { rerender } = render(grid(original));
    const card = screen.getByText("First card");
    rerender(grid([second, first]));
    expect(screen.getByText("First card")).toBe(card);
    fireEvent.click(card);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(first);
  });

  it("applies the kind, rarity and sort filters on page one", async () => {
    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Levi");

    act(() => {
      setCardsKind("anime");
      setCardsRarity("rare");
      setCardsSort("value");
    });

    await waitFor(() =>
      expect(lastCollectionArgs()).toMatchObject({
        kind: "anime",
        rarity: "rare",
        sort: "value",
        page: 1,
        pageSize: 36,
      })
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Вариант" }));
    await user.click(await screen.findByRole("option", { name: "Голографическая" }));
    await waitFor(() =>
      expect(lastCollectionArgs()).toMatchObject({ variant: "holo", sort: "value" })
    );

    act(() => setCardsSort("variant"));
    await waitFor(() =>
      expect(lastCollectionArgs()).toMatchObject({ sort: "variant", sortDir: "desc" })
    );
    expect(await screen.findByText("Страница 1")).toBeTruthy();
  });

  it("hides results from the old filter until the new request finishes", async () => {
    const filtered = Promise.withResolvers<ReturnType<typeof makeCollectionPage>>();
    mockInvoke.mockImplementation((command: unknown, args: unknown) => {
      if (command !== "cards_collection") return Promise.resolve(null);

      if (args && typeof args === "object" && "rarity" in args && args.rarity === "rare") {
        return filtered.promise;
      }

      return Promise.resolve(
        makeCollectionPage({ items: [makeCollectionItem({ title: "Unfiltered card" })] })
      );
    });
    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Unfiltered card");

    act(() => setCardsRarity("rare"));
    expect(screen.queryByText("Unfiltered card")).toBeNull();

    await act(async () =>
      filtered.resolve(
        makeCollectionPage({
          items: [makeCollectionItem({ title: "Filtered card", rarity: "rare" })],
        })
      )
    );
    expect(await screen.findByText("Filtered card")).toBeTruthy();
    expect(screen.queryByText("Unfiltered card")).toBeNull();
  });

  it("keeps the opened rarity when the same finish exists at several rarities", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images: [], preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            pageSize: 36,
            items: [
              makeCollectionItem({
                entityId: 45_627,
                title: "Levi",
                rarity: "epic",
                variant: "holo",
                value: 20,
              }),
            ],
          })
        );
      }

      if (command === "cards_card_variants") {
        return Promise.resolve([
          makeCollectionItem({
            entityId: 45_627,
            title: "Levi",
            rarity: "common",
            variant: "holo",
            value: 3,
          }),
          makeCollectionItem({
            entityId: 45_627,
            title: "Levi",
            rarity: "epic",
            variant: "holo",
            value: 20,
          }),
        ]);
      }

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    fireEvent.click(await screen.findByRole("button", { name: /Levi/ }));

    await waitFor(() =>
      expect(document.querySelector(".cards-detail-art .cards-inner")?.className).toContain(
        "cards-variant-holo"
      )
    );
    expect(document.querySelector(".cards-detail-value span")?.textContent).toBe("20");
  });

  it("loads the next grid page without pagination", async () => {
    mockInvoke.mockImplementation((command: unknown, args: unknown) => {
      if (command !== "cards_collection") return Promise.resolve(null);
      const request = args as { page?: number; pageSize?: number };
      const page = request.page ?? 1;

      return Promise.resolve(
        makeCollectionPage({
          total: 96,
          page,
          pageSize: request.pageSize ?? 48,
          items: Array.from({ length: 48 }, (_, index) =>
            makeCollectionItem({
              entityId: page * 1000 + index,
              title: `Card ${page}-${index}`,
            })
          ),
        })
      );
    });

    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Card 1-0");
    await enableInfiniteScroll();

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith(
        "cards_collection",
        expect.objectContaining({ page: 2, pageSize: 48 })
      )
    );
    expect(await screen.findByText("Card 2-0")).toBeTruthy();
    expect(screen.queryByText("Страница 1")).toBeNull();
  });

  it("returns the album to page-one pagination when the binder is selected", async () => {
    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Levi");

    await enableInfiniteScroll();
    await waitFor(() => expect(lastCollectionArgs()).toMatchObject({ pageSize: 48 }));
    expect(screen.queryByText("Страница 1")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Биндер" }));

    expect(await screen.findByTestId("binder")).toBeTruthy();
    await waitFor(() => expect(lastCollectionArgs()).toMatchObject({ page: 1, pageSize: 12 }));
    expect(screen.getByText("Страница 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Бесконечный скролл" })).toBeNull();
  });

  it("pages the binder through the pagination control state", async () => {
    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Levi");
    fireEvent.click(screen.getByRole("button", { name: "Биндер" }));
    await waitFor(() => expect(lastCollectionArgs()).toMatchObject({ pageSize: 12 }));

    act(() => setCardsBinderPage(1));

    await waitFor(() => expect(lastCollectionArgs()).toMatchObject({ page: 2 }));
    expect(await screen.findByText("Страница 2")).toBeTruthy();
  });

  it("keeps the current page rendered while the next uncached page loads", async () => {
    let resolvePage: (value: ReturnType<typeof makeCollectionPage>) => void = () => {};

    mockInvoke.mockImplementation((command: unknown, args: unknown) => {
      if (command !== "cards_collection") return Promise.resolve(null);
      const page = (args as { page?: number } | undefined)?.page ?? 1;

      if (page === 2) {
        return new Promise((resolve) => {
          resolvePage = resolve as (value: ReturnType<typeof makeCollectionPage>) => void;
        });
      }

      return Promise.resolve(makeCollectionPage({ total: 48 }));
    });

    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Levi");
    fireEvent.click(screen.getByRole("button", { name: "Биндер" }));
    await waitFor(() => expect(lastCollectionArgs()).toMatchObject({ pageSize: 12 }));

    act(() => setCardsBinderPage(1));

    expect(screen.getByText("Levi")).toBeTruthy();

    await act(async () => resolvePage(makeCollectionPage({ total: 48, page: 2 })));
    expect(await screen.findByText("Страница 2")).toBeTruthy();
  });

  it("switches the displayed variant when the same card is owned in several", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images: [], preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            pageSize: 36,
            items: [
              makeCollectionItem({
                entityId: 45_627,
                title: "Levi",
                rarity: "rare",
                variant: "normal",
                value: 10,
              }),
            ],
          })
        );
      }

      if (command === "cards_set_card_variant") return Promise.resolve(1);

      if (command === "cards_card_variants") {
        return Promise.resolve([
          makeCollectionItem({
            entityId: 45_627,
            title: "Levi",
            rarity: "rare",
            variant: "normal",
            value: 10,
          }),
          makeCollectionItem({
            entityId: 45_627,
            title: "Levi",
            rarity: "rare",
            variant: "foil",
            value: 30,
          }),
        ]);
      }

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    const user = userEvent.setup();
    fireEvent.click(await screen.findByRole("button", { name: /Levi/ }));
    await user.click(await screen.findByRole("combobox", { name: "Вариант" }));
    await user.click(await screen.findByRole("option", { name: "Фольгированная" }));

    const labels = Array.from(document.querySelectorAll("dt")).map((node) => node.textContent);
    expect(labels).toContain("Вариант");
    expect(document.querySelector(".cards-detail-value span")?.textContent).toBe("30");
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("cards_set_card_variant", {
        kind: "character",
        entityId: 45_627,
        variant: "foil",
      })
    );
  });

  it("clears the collection only after two confirmations", async () => {
    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Levi");

    fireEvent.click(screen.getByRole("button", { name: "Ещё действия" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Очистить коллекцию" }));
    fireEvent.click(await screen.findByRole("button", { name: "Продолжить" }));

    const called = () =>
      mockInvoke.mock.calls.some(([command]) => command === "cards_reset_collection");
    expect(called()).toBe(false);

    fireEvent.click(await screen.findByRole("button", { name: "Очистить" }));
    await waitFor(() => expect(called()).toBe(true));
  });

  it("previews another art and saves it only after Check", async () => {
    const images = [
      { url: "https://cdn/levi-1.jpg", thumbUrl: "https://cdn/levi-1-thumb.jpg" },
      { url: "https://cdn/levi-2.jpg", thumbUrl: "https://cdn/levi-2-thumb.jpg" },
    ];
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images, preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            pageSize: 36,
            items: [makeCollectionItem({ entityId: 45_627, title: "Levi" })],
          })
        );
      }

      if (command === "cards_set_preferred_image") return Promise.resolve(1);

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    fireEvent.click(await screen.findByRole("button", { name: /Levi/ }));
    expect(await screen.findByRole("button", { name: "Следующий арт" })).toBeTruthy();
    expect(document.querySelector(".cards-detail-gallery-counter")?.textContent).toBe("1 / 2");

    fireEvent.click(screen.getByRole("button", { name: "Следующий арт" }));
    expect(document.querySelector(".cards-detail-gallery-counter")?.textContent).toBe("2 / 2");
    fireEvent.click(screen.getByRole("button", { name: "Выбрать этот арт" }));

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("cards_set_preferred_image", {
        kind: "character",
        entityId: 45_627,
        imageUrl: "https://cdn/levi-2.jpg",
      })
    );
  });

  it("shows the source anime and the obtained dates without a dust action", async () => {
    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Levi");

    fireEvent.click(screen.getByRole("button", { name: /Levi/ }));
    expect(await screen.findByText("Shingeki no Kyojin")).toBeTruthy();
    const labels = Array.from(document.querySelectorAll("dt")).map((node) => node.textContent);
    expect(labels).toEqual(["Редкость", "Ценность", "Копии", "Получена", "Последняя"]);
    const facts = Array.from(document.querySelectorAll(".cards-detail-grid dd"));
    expect(facts[0]?.textContent).toBe("Обычная");
    expect(screen.queryAllByText("Обычная").length).toBeGreaterThan(0);
    const dates = document.querySelectorAll("time");
    expect(dates).toHaveLength(2);
    expect(dates[0]?.getAttribute("title")).not.toBe("");
    expect(dates[0]?.textContent).toMatch(/назад$/);

    expect(screen.queryByRole("button", { name: "Разобрать" })).toBeNull();
    expect(mockInvoke).not.toHaveBeenCalledWith("cards_dust", expect.anything());
  });

  it("offers a header action to open the anime of an anime card", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images: [], preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            pageSize: 36,
            items: [
              makeCollectionItem({
                kind: "anime",
                entityId: 16_498,
                title: "Shingeki no Kyojin",
                rarity: "rare",
                variant: "normal",
                collectionAnimeId: null,
                collectionTitle: null,
              }),
            ],
          })
        );
      }

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    fireEvent.click(await screen.findByRole("button", { name: /Shingeki no Kyojin/ }));

    expect(await screen.findByRole("button", { name: "Открыть аниме" })).toBeTruthy();
  });

  it("offers the anime action for characters with an anime source", async () => {
    renderWithCardsClient(<AlbumCards />);
    fireEvent.click(await screen.findByRole("button", { name: /Levi/ }));

    expect(await screen.findByRole("button", { name: "Открыть аниме" })).toBeTruthy();
  });

  it("hides the anime action for manga-only characters", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images: [], preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            pageSize: 36,
            items: [
              makeCollectionItem({
                entityId: 270_493,
                title: "Manga-only character",
                collectionAnimeId: null,
                collectionTitle: "One Piece",
              }),
            ],
          })
        );
      }

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    fireEvent.click(await screen.findByRole("button", { name: /Manga-only character/ }));

    expect(await screen.findByRole("heading", { name: "Manga-only character" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Открыть аниме" })).toBeNull();
  });

  it("opens a staff card in the in-app AniList profile", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images: [], preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            items: [
              makeCollectionItem({
                kind: "staff",
                entityId: 42,
                title: "Hayao Miyazaki",
                collectionAnimeId: null,
                collectionTitle: null,
              }),
            ],
          })
        );
      }

      if (command === "get_staff_characters") {
        return Promise.resolve({
          id: 42,
          name: "Hayao Miyazaki",
          native_name: null,
          image: null,
          about: "Director",
          favourites: 10,
          site_url: null,
          character_count: 0,
          media_count: 0,
          characters: [],
          media: [],
        });
      }

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    fireEvent.click(await screen.findByRole("button", { name: /Hayao Miyazaki/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Открыть на AniList" }));

    expect(await screen.findByText("О себе")).toBeTruthy();
    expect(await screen.findByText(/Персонаж/)).toBeTruthy();
  });

  it("opens a studio card in the in-app AniList profile", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images: [], preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            items: [
              makeCollectionItem({
                kind: "studio",
                entityId: 2,
                title: "Studio Ghibli",
                collage: ["https://cdn/ghibli.jpg"],
                collectionAnimeId: null,
                collectionTitle: null,
              }),
            ],
          })
        );
      }

      if (command === "search_anilist_by_studio") {
        return Promise.resolve([{ id: 21, title: "Work A" }]);
      }

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    fireEvent.click(await screen.findByRole("button", { name: /Studio Ghibli/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Открыть на AniList" }));

    expect(await screen.findByText("Работы студии")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Work A" })).toBeTruthy();
  });

  it("marks favorite cards in the album", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_gallery") {
        return Promise.resolve({ images: [], preferredUrl: null });
      }

      if (command === "cards_collection") {
        return Promise.resolve(
          makeCollectionPage({
            total: 1,
            items: [makeCollectionItem({ entityId: 45_627, title: "Levi", isFavorite: true })],
          })
        );
      }

      return Promise.resolve(null);
    });

    renderWithCardsClient(<AlbumCards />);
    await screen.findByText("Levi");

    expect(screen.getByTestId("card-favorite")).toBeTruthy();
  });
});
