import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import PageFindBar from "@/components/shared/keyboard/findBar.keyboard";
import {
  closeFindBar,
  openFindBar,
  setFindBarCaseSensitive,
  setFindBarWholeWords,
} from "@/store/findBar.store";
import { patchSettings } from "@/store/settings.store";

const nodes: HTMLElement[] = [];

const content = (text: string): HTMLElement => {
  const element = document.createElement("div");
  element.textContent = text;
  document.body.append(element);
  nodes.push(element);

  return element;
};

beforeEach(() => {
  patchSettings({ language: "ru" });
  closeFindBar();

  if (typeof Element.prototype.scrollIntoView !== "function") {
    (Element.prototype as unknown as Record<string, unknown>).scrollIntoView = () => undefined;
  } else {
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => undefined);
  }
});

afterEach(() => {
  cleanup();
  closeFindBar();
  setFindBarCaseSensitive(false);
  setFindBarWholeWords(false);
  vi.restoreAllMocks();

  for (const item of nodes.splice(0)) item.remove();
});

const openBar = (): void => {
  render(<PageFindBar />);
  openFindBar();
};

describe("PageFindBar", () => {
  it("renders nothing while closed", () => {
    render(<PageFindBar />);
    expect(screen.queryByRole("search")).toBeNull();
  });

  it("opens with a focused input and an empty counter", async () => {
    openBar();
    const input = await screen.findByPlaceholderText("Найти на странице...");
    expect(document.activeElement).toBe(input);
    expect(screen.getByText("0 / 0")).toBeTruthy();
  });

  it("counts matches while typing", async () => {
    content("alpha beta alpha");
    const user = userEvent.setup();
    openBar();
    await user.type(await screen.findByPlaceholderText("Найти на странице..."), "alpha");
    expect(await screen.findByText("1 / 2")).toBeTruthy();
  });

  it("steps through matches with Enter and Shift+Enter", async () => {
    content("alpha beta alpha");
    const user = userEvent.setup();
    openBar();
    const input = await screen.findByPlaceholderText("Найти на странице...");
    await user.type(input, "alpha");
    await screen.findByText("1 / 2");
    await user.keyboard("{Enter}");
    expect(await screen.findByText("2 / 2")).toBeTruthy();
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(await screen.findByText("1 / 2")).toBeTruthy();
  });

  it("opens on Ctrl+F", async () => {
    render(<PageFindBar />);
    expect(screen.queryByRole("search")).toBeNull();
    fireEvent.keyDown(window, { key: "f", code: "KeyF", ctrlKey: true });
    expect(await screen.findByPlaceholderText("Найти на странице...")).toBeTruthy();
  });

  it("closes on Escape through the overlay stack", async () => {
    openBar();
    const input = await screen.findByPlaceholderText("Найти на странице...");
    fireEvent.keyDown(input, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("search")).toBeNull();
  });

  it("marks search inside a virtualized list", async () => {
    const holder = document.createElement("div");
    holder.dataset.virtualList = "";
    const button = document.createElement("button");
    button.textContent = "inside";
    holder.append(button);
    document.body.append(holder);
    nodes.push(holder);
    render(<PageFindBar />);
    button.focus();
    fireEvent.keyDown(button, { key: "f", code: "KeyF", ctrlKey: true });
    expect(await screen.findByText("Ищет только по видимому содержимому")).toBeTruthy();
  });

  it("hides the virtual marker outside virtualized lists", async () => {
    openBar();
    await screen.findByPlaceholderText("Найти на странице...");
    expect(screen.queryByText("Ищет только по видимому содержимому")).toBeNull();
  });

  it("steps with the arrow buttons", async () => {
    content("alpha beta alpha");
    const user = userEvent.setup();
    openBar();
    await user.type(await screen.findByPlaceholderText("Найти на странице..."), "alpha");
    await screen.findByText("1 / 2");
    await user.click(screen.getByRole("button", { name: "Следующее совпадение" }));
    expect(await screen.findByText("2 / 2")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Предыдущее совпадение" }));
    expect(await screen.findByText("1 / 2")).toBeTruthy();
  });

  it("steps with n outside editable targets", async () => {
    content("alpha beta alpha");
    const user = userEvent.setup();
    openBar();
    await user.type(await screen.findByPlaceholderText("Найти на странице..."), "alpha");
    await screen.findByText("1 / 2");
    const button = document.createElement("button");
    button.textContent = "row";
    document.body.append(button);
    nodes.push(button);
    button.focus();
    fireEvent.keyDown(button, { key: "n", code: "KeyN" });
    expect(await screen.findByText("2 / 2")).toBeTruthy();
    fireEvent.keyDown(button, { key: "N", code: "KeyN", shiftKey: true });
    expect(await screen.findByText("1 / 2")).toBeTruthy();
  });

  it("narrows to whole words behind its toggle", async () => {
    content("alphabet alpha");
    const user = userEvent.setup();
    openBar();
    await user.type(await screen.findByPlaceholderText("Найти на странице..."), "alpha");
    await screen.findByText("1 / 2");
    await user.click(screen.getByRole("button", { name: "Только целые слова" }));
    expect(await screen.findByText("1 / 1")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Только целые слова" }).getAttribute("aria-pressed")
    ).toBe("true");
  });

  it("respects case behind its toggle", async () => {
    content("Alpha ALPHA");
    const user = userEvent.setup();
    openBar();
    await user.type(await screen.findByPlaceholderText("Найти на странице..."), "Alpha");
    await screen.findByText("1 / 2");
    await user.click(screen.getByRole("button", { name: "Учитывать регистр" }));
    expect(await screen.findByText("1 / 1")).toBeTruthy();
  });
});
