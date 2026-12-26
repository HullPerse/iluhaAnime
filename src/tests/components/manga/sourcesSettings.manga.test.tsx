import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";

import MangaSourceSettings from "@/routes/components/manga/sources/settings.sources";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const initialNsfw = settingsAtoms.mangaSourceNsfw.get();
const initialShowRx = settingsAtoms.mangaSourceShowRx.get();

afterEach(() => {
  cleanup();
  patchSettings({ mangaSourceNsfw: initialNsfw, mangaSourceShowRx: initialShowRx });
});

const renderSettings = () =>
  render(<MangaSourceSettings source="mangadex" name="MangaDex" onClose={() => undefined} />);

it("keeps the Rx switch disabled until 18+ is enabled", async () => {
  patchSettings({
    mangaSourceNsfw: { ...initialNsfw, mangadex: false },
    mangaSourceShowRx: { ...initialShowRx, mangadex: false },
  });
  renderSettings();
  const adult = screen.getByRole("checkbox", { name: "Показывать 18+" });
  const rx = screen.getByRole("checkbox", { name: "Показывать Rx тайтлы" });
  expect(Object.hasOwn(rx.dataset, "disabled")).toBe(true);

  fireEvent.click(adult);
  await waitFor(() => expect(Object.hasOwn(rx.dataset, "disabled")).toBe(false));

  fireEvent.click(rx);
  await waitFor(() => expect(settingsAtoms.mangaSourceShowRx.get().mangadex).toBe(true));
});

it("clears Rx when 18+ is turned off", async () => {
  patchSettings({
    mangaSourceNsfw: { ...initialNsfw, mangadex: true },
    mangaSourceShowRx: { ...initialShowRx, mangadex: true },
  });
  renderSettings();
  const adult = screen.getByRole("checkbox", { name: "Показывать 18+" });

  fireEvent.click(adult);
  await waitFor(() => expect(settingsAtoms.mangaSourceNsfw.get().mangadex).toBe(false));
  expect(settingsAtoms.mangaSourceShowRx.get().mangadex).toBe(false);
});
