import { fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";

import Image from "@/components/ui/image.component";
import { isAniListPlaceholder } from "@/lib/anilist/image.utils";

const placeholder = "https://s4.anilist.co/file/anilistcdn/character/large/default.jpg";

afterEach(() => vi.useRealTimers());

it("recognizes CDN placeholders without matching real images or other hosts", () => {
  expect(isAniListPlaceholder(`${placeholder}?v=2#image`)).toBe(true);
  expect(isAniListPlaceholder(placeholder.replace("large", "medium"))).toBe(true);

  for (const url of [
    "/default.jpg",
    "https://example.com/default.jpg",
    placeholder.replace("anilist.co/", "anilist.co.evil/"),
    placeholder.replace("default.jpg", "123.jpg"),
  ]) {
    expect(isAniListPlaceholder(url)).toBe(false);
  }
});

it("renders an accessible embossed fallback without loading the CDN placeholder", () => {
  const { container, rerender } = render(<Image src={placeholder} alt="Персонаж" />);
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector(".image-fallback-emboss")).not.toBeNull();
  expect(screen.getByRole("img", { name: "Персонаж" })).not.toBeNull();
  expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("false");
  rerender(<Image src="https://example.com/portrait.jpg" alt="Персонаж" />);
  expect(container.querySelector("img")?.getAttribute("src")).toBe(
    "https://example.com/portrait.jpg"
  );
  rerender(<Image src="" alt="Персонаж" />);
  expect(container.querySelector("img")).toBeNull();
});

it("shows the same fallback after the existing loading retries fail", () => {
  vi.useFakeTimers();

  const { container } = render(<Image src="https://example.com/broken.jpg" alt="Аниме" />);

  for (const delay of [500, 1500]) {
    fireEvent.error(screen.getByRole("img"));
    act(() => vi.advanceTimersByTime(delay));
  }

  fireEvent.error(screen.getByRole("img"));
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector(".image-fallback-emboss")).not.toBeNull();
});
