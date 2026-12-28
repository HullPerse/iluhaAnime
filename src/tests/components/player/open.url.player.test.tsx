import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import OpenUrl from "@/routes/components/player/open.url.player";
import { mockInvoke } from "@/tests/mocks";

const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
afterEach(() => {
  if (originalAnimate) Object.defineProperty(Element.prototype, "animate", originalAnimate);
  else Reflect.deleteProperty(Element.prototype, "animate");
  vi.restoreAllMocks();
});

it("validates links and opens a direct radio URL without a required extension", async () => {
  mockInvoke.mockResolvedValue(undefined);
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: vi.fn(() => ({ cancel: vi.fn(), finished: Promise.resolve() })),
  });
  render(<OpenUrl />);
  fireEvent.click(screen.getByRole("button", { name: "Открыть ссылку" }));
  const dialog = screen.getByRole("dialog");
  const input = within(dialog).getByLabelText("Ссылка на медиа или плейлист");
  fireEvent.change(input, { target: { value: "file:///C:/test.mp4" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Открыть ссылку" }));
  expect(within(dialog).getByRole("alert")).toBeTruthy();
  expect(mockInvoke.mock.calls.some(([name]) => name === "player_open")).toBe(false);
  fireEvent.change(input, { target: { value: "https://pool.anison.fm/AniSonFM(320)" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Открыть ссылку" }));
  await waitFor(() =>
    expect(mockInvoke).toHaveBeenCalledWith(
      "player_open",
      expect.objectContaining({ files: ["https://pool.anison.fm/AniSonFM(320)"] }),
    ),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
