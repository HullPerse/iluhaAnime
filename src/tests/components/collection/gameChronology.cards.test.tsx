import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import GameChronology from "@/routes/components/collection/gameChronology.cards";
import { patchSettings } from "@/store/settings.store";
import { mockInvoke } from "@/tests/mocks";
import { renderWithCardsClient } from "@/tests/components/collection/render.cards";
import type { DailyChronologyView } from "@/types/api/daily";

const day = "2026-12-11";
const cards = [
  { id: 1, title: "Cowboy Bebop", year: 1998 },
  { id: 1535, title: "Death Note", year: 2006 },
  { id: 9253, title: "Steins;Gate", year: 2011 },
  { id: 101922, title: "Demon Slayer: Kimetsu no Yaiba", year: 2019 },
  { id: 154587, title: "Frieren: Beyond Journey's End", year: 2023 },
];
let view: DailyChronologyView;

beforeEach(() => {
  patchSettings({ language: "ru" });
  view = {
    cards: cards.toReversed().map((card) => ({ ...card, year: null })),
    slots: cards.map(() => null),
    result: null,
  };
  mockInvoke.mockImplementation(async (command, args) => {
    if (command === "daily_game_history") return [];

    if (command === "daily_chronology_covers" && Array.isArray(args?.ids)) {
      return Object.fromEntries(
        args.ids
          .filter((id: unknown) => typeof id === "number")
          .map((id: number) => [id, `https://s4.anilist.co/${id}.jpg`])
      );
    }

    if (command !== "daily_chronology_play") throw new Error(`Unexpected command ${command}`);

    const slots = args?.slots;

    if (Array.isArray(slots) && !view.result) {
      view.slots = slots;

      if (args?.submit) {
        const correctOrder = cards.map(({ id }) => id);
        const correct = correctOrder.filter((id, index) => id === slots[index]).length;
        view.cards = cards.toReversed();
        view.result = {
          correct,
          correctOrder,
          rewardPackId: correct === cards.length ? `daily-${day}-chronology` : null,
        };
      }
    }

    return structuredClone(view);
  });
});

const selectCard = (title: string) =>
  fireEvent.click(screen.getByRole("button", { name: `Выбрать или перетащить: ${title}` }));

const placeInSlot = async (title: string, slot: number) => {
  selectCard(title);
  fireEvent.click(screen.getByRole("button", { name: `Слот ${slot}` }));
  const timeline = screen.getByRole("list", { name: "Порядок выхода аниме" });
  const row = within(timeline)
    .getAllByRole("listitem")
    .at(slot - 1);

  if (!row) throw new Error(`Missing slot ${slot}`);
  await within(row).findByText(title);
};

it("checks a full timeline once, reveals the solution and reopens the saved result", async () => {
  const onClose = vi.fn();
  const game = renderWithCardsClient(<GameChronology day={day} onClose={onClose} />);

  const check = await screen.findByRole<HTMLButtonElement>("button", { name: "Проверить" });
  const timeline = screen.getByRole("list", { name: "Порядок выхода аниме" });
  const bank = screen.getByRole("list", { name: "Карточки аниме" });

  expect(within(timeline).getAllByRole("listitem")).toHaveLength(5);
  expect(timeline.querySelectorAll("img")).toHaveLength(0);
  await waitFor(() => expect(bank.querySelectorAll("img")).toHaveLength(5));
  expect([...bank.querySelectorAll("img")].map((image) => image.src)).toEqual(
    cards.toReversed().map(({ id }) => `https://s4.anilist.co/${id}.jpg`)
  );
  expect(screen.queryByText(/Перетащи аниме в слоты/)).toBeNull();
  expect(screen.queryByText("Карточки аниме")).toBeNull();
  expect(check.disabled).toBe(true);
  expect(screen.queryByText("1998")).toBeNull();

  for (const [index, { title }] of cards.toReversed().entries()) {
    await placeInSlot(title, index + 1);
  }

  expect(check.disabled).toBe(false);
  expect(bank.querySelectorAll("img")).toHaveLength(0);
  fireEvent.click(check);
  const verdict = await screen.findByText("Есть ошибки");

  expect(verdict.getAttribute("role")).toBe("status");
  expect(screen.getByText("На своих местах: 1 / 5")).toBeTruthy();
  const solution = screen.getByRole("heading", { name: "Правильный порядок" }).closest("section");
  expect(solution?.querySelector("li")?.textContent).toBe("1998 Cowboy Bebop");
  expect(screen.queryByRole("button", { name: "Проверить" })).toBeNull();
  expect(await screen.findByRole("table")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "К режимам" }));
  expect(onClose).toHaveBeenCalledOnce();
  game.unmount();
  renderWithCardsClient(<GameChronology day={day} onClose={onClose} />);
  expect(await screen.findByText("На своих местах: 1 / 5")).toBeTruthy();
});

it("swaps two occupied slots, returns a card, and saves the latest draft", async () => {
  const game = renderWithCardsClient(<GameChronology day={day} onClose={vi.fn()} />);
  const timeline = await screen.findByRole("list", { name: "Порядок выхода аниме" });
  const bank = screen.getByRole("list", { name: "Карточки аниме" });
  await placeInSlot("Cowboy Bebop", 1);
  await placeInSlot("Death Note", 2);

  selectCard("Cowboy Bebop");
  selectCard("Death Note");
  await waitFor(() =>
    expect(
      within(timeline)
        .getAllByRole("listitem")
        .slice(0, 2)
        .map((slot) => slot.querySelector(".chronology-card-title")?.textContent)
    ).toEqual(["Death Note", "Cowboy Bebop"])
  );

  fireEvent.click(screen.getByRole("button", { name: "Вернуть карточку: Cowboy Bebop" }));
  expect(await within(timeline).findByRole("button", { name: "Слот 2" })).toBeTruthy();
  expect(within(bank).getByText("Cowboy Bebop")).toBeTruthy();
  await waitFor(() => expect(view.slots).toEqual([1535, null, null, null, null]));
  game.unmount();
  renderWithCardsClient(<GameChronology day={day} onClose={vi.fn()} />);
  const reopened = await screen.findByRole("list", { name: "Порядок выхода аниме" });
  expect(within(reopened).getByText("Death Note")).toBeTruthy();
  expect(within(reopened).getByRole("button", { name: "Слот 2" })).toBeTruthy();
});
