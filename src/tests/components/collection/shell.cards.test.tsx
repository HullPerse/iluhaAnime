import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import CollectionShell from "@/routes/components/collection/shell.cards";
import { resetCardsStore } from "@/store/cards.store";

import {
  makeBootstrap,
  makeCardsStats,
  makeCollectionItem,
  makeCollectionPage,
  makePack,
} from "@/tests/fixtures/cards/cards.fixture";
import { mockInvoke, mockListen } from "@/tests/mocks";
import { renderWithCardsClient } from "@/tests/components/collection/render.cards";

const NO_STARTER = {
  connected: false,
  userId: 0,
  completed: 0,
  granted: false,
  packs: 0,
};

const NO_UNREAD = { packs: 0, cards: 0 };
const NO_SEEN = { packsReadAt: 0, albumReadAt: 0 };

const shell = (
  stats = makeCardsStats({ totalCards: 2 }),
  unread = NO_UNREAD,
  bootstrap = makeBootstrap(),
  seen = NO_SEEN
) => ({ bootstrap, stats, unread, seen });

beforeEach(() => {
  mockListen.mockResolvedValue(() => undefined);
  mockInvoke.mockImplementation((command: unknown) => {
    if (command === "cards_shell") return Promise.resolve(shell());

    if (command === "cards_mark_seen") return Promise.resolve(NO_SEEN);

    if (command === "cards_starter_status") return Promise.resolve(NO_STARTER);

    if (command === "cards_collection")
      return Promise.resolve(makeCollectionPage({ items: [], total: 0 }));

    return Promise.resolve(null);
  });
});

afterEach(() => {
  resetCardsStore();
  cleanup();
});

describe("collection shell", () => {
  it("drains preparation batches and hides the action once every available pack is ready", async () => {
    let prepared = 0;
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell") return Promise.resolve(shell());

      if (command === "cards_starter_status") return Promise.resolve(NO_STARTER);

      if (command === "cards_packs")
        return Promise.resolve(
          Array.from({ length: 3 }, (_, i) =>
            makePack({ id: `batch-${i}`, contentsState: i < prepared ? "ready" : "pending" })
          )
        );

      if (command === "cards_prepare_packs") {
        prepared++;

        return Promise.resolve({ prepared: 1, failed: 0, repaired: 0, unnotified: 0 });
      }

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);
    fireEvent.click(await screen.findByTestId("collection-prepare-packs"));
    await waitFor(() => expect(screen.queryByTestId("collection-prepare-packs")).toBeNull());
    expect(prepared).toBe(3);
  });
  it("shows the tabs and the wallet", async () => {
    renderWithCardsClient(<CollectionShell />);

    expect(await screen.findByRole("tab", { name: "Паки" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Альбом" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Магазин" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Подарки" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "iluhaGuesser" })).toBeTruthy();
    expect(screen.getByTestId("daily-reset-timer")).toBeTruthy();
    const count = await screen.findByTestId("collection-card-count");
    expect(count.textContent).toBe("2");
    const wallet = await screen.findByTitle("Чубрики");
    expect(wallet.textContent).toContain("500");
  });

  it("shows the active gift count next to the gifts tab", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell")
        return Promise.resolve(shell(makeCardsStats({ totalCards: 2, activeGifts: 2 })));

      if (command === "cards_starter_status") return Promise.resolve(NO_STARTER);

      if (command === "cards_collection")
        return Promise.resolve(makeCollectionPage({ items: [], total: 0 }));

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);

    const badge = await screen.findByTestId("collection-active-gifts");
    expect(badge.textContent).toBe("2");
    expect(badge.title).toBe("Действующих подарков: 2");
  });

  it("shows the pack queue and opens the preparation dialog", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell") return Promise.resolve(shell());

      if (command === "cards_starter_status") return Promise.resolve(NO_STARTER);

      if (command === "cards_packs")
        return Promise.resolve([
          makePack({ id: "pending", contentsState: "pending" }),
          makePack({ id: "failed", contentsState: "failed" }),
          makePack({ id: "ready", contentsState: "ready" }),
          makePack({ id: "opened", openedAt: 1_760_000_100 }),
        ]);

      if (command === "cards_prepare_packs")
        return Promise.resolve({ prepared: 0, failed: 0, repaired: 0, unnotified: 0 });

      if (command === "cards_collection")
        return Promise.resolve(makeCollectionPage({ items: [], total: 0 }));

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);

    const badge = await screen.findByTestId("collection-pending-packs");
    expect(badge.textContent).toBe("⏳2");

    fireEvent.click(await screen.findByTestId("collection-prepare-packs"));

    expect(await screen.findByText("Подготовка паков")).toBeTruthy();
    expect(await screen.findByText("В очереди: 2")).toBeTruthy();
  });

  it("shows unread badges on the packs and album tabs", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell")
        return Promise.resolve(shell(makeCardsStats({ totalCards: 2 }), { packs: 3, cards: 2 }));

      if (command === "cards_starter_status") return Promise.resolve(NO_STARTER);

      if (command === "cards_collection")
        return Promise.resolve(makeCollectionPage({ items: [], total: 0 }));

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);

    const packsBadge = await screen.findByTestId("collection-unread-packs");
    expect(packsBadge.textContent).toBe("[3]");
    expect(screen.getByTestId("collection-unread-album").textContent).toBe("[2]");
  });

  it("does not mark already read cards new on a cold mount", async () => {
    const seen = { packsReadAt: 100, albumReadAt: 100 };
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell")
        return Promise.resolve(shell(undefined, undefined, undefined, seen));

      if (command === "cards_mark_seen") return Promise.resolve(seen);

      if (command === "cards_collection")
        return Promise.resolve(
          makeCollectionPage({
            items: [makeCollectionItem({ title: "Levi", firstObtainedAt: 50 })],
            total: 1,
          })
        );

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);

    fireEvent.click(await screen.findByRole("tab", { name: "Альбом" }));

    expect(await screen.findByText("Levi")).toBeTruthy();
    expect(screen.queryByTestId("card-new")).toBeNull();
  });

  it("keeps the removed daily test button out of the UI", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell") return Promise.resolve(shell());

      if (command === "cards_starter_status") return Promise.resolve(NO_STARTER);

      if (command === "cards_collection")
        return Promise.resolve(makeCollectionPage({ items: [], total: 0 }));

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);

    fireEvent.click(await screen.findByRole("tab", { name: "Альбом" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ещё действия" }));
    expect(await screen.findByRole("menuitem", { name: "Очистить коллекцию" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reset daily" })).toBeNull();
  });

  it("shows the bootstrap error and retries", async () => {
    mockInvoke.mockRejectedValueOnce(new Error("database is busy"));
    renderWithCardsClient(<CollectionShell />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Не удалось загрузить коллекцию.");

    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell") return Promise.resolve(shell());

      if (command === "cards_starter_status") return Promise.resolve(NO_STARTER);

      return Promise.resolve(null);
    });
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    await waitFor(() => expect(screen.getByTitle("Чубрики").textContent).toContain("500"));
  });

  it("hides the starter claim when the profile has no completed anime", async () => {
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell") return Promise.resolve(shell(makeCardsStats()));

      if (command === "cards_starter_status")
        return Promise.resolve({
          connected: true,
          userId: 7,
          completed: 0,
          granted: false,
          packs: 0,
        });

      if (command === "cards_collection")
        return Promise.resolve(makeCollectionPage({ items: [], total: 0 }));

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);

    await screen.findByRole("tab", { name: "Паки" });
    expect(screen.queryByRole("button", { name: "Забрать паки" })).toBeNull();
  });

  it("claims the profile starter once and hides the button", async () => {
    let claimed = false;
    mockInvoke.mockImplementation((command: unknown) => {
      if (command === "cards_shell")
        return Promise.resolve(
          shell(
            makeCardsStats(),
            { packs: 0, cards: 0 },
            makeBootstrap({ starterGranted: claimed })
          )
        );

      if (command === "cards_starter_status")
        return Promise.resolve({
          connected: true,
          userId: 7,
          completed: 12,
          granted: claimed,
          packs: claimed ? 3 : 0,
        });

      if (command === "cards_grant_starter") {
        claimed = true;

        return Promise.resolve({ granted: true, packs: 3 });
      }

      if (command === "cards_collection")
        return Promise.resolve(makeCollectionPage({ items: [], total: 0 }));

      return Promise.resolve(null);
    });
    renderWithCardsClient(<CollectionShell />);

    const button = await screen.findByRole("button", { name: "Забрать паки" });
    fireEvent.click(button);

    await waitFor(() => expect(screen.queryByRole("button", { name: "Забрать паки" })).toBeNull());
    expect(mockInvoke).toHaveBeenCalledWith(
      "cards_grant_starter",
      expect.objectContaining({ userId: 7 })
    );
  });
});
