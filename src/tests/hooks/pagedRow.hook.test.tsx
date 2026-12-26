import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { STATUS_TAB_WIDTH } from "@/config/anilist/statuses.config";
import { usePagedRow } from "@/hooks/pagedRow.hook";

const labels = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];
const widthForThree = STATUS_TAB_WIDTH * 3 + 8;

function PagedOptions({ visible, active = 0 }: { visible: boolean; active?: number }) {
  const { rowRef, start, end, stepPage } = usePagedRow(labels.length, active);

  if (!visible) return null;

  return (
    <>
      <button type="button" onClick={() => stepPage(-1)}>
        Previous
      </button>
      <div ref={rowRef} role="group" aria-label="Options">
        {labels.slice(start, end).map((label) => (
          <button type="button" key={label}>
            {label}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => stepPage(1)}>
        Next
      </button>
    </>
  );
}

function options() {
  return within(screen.getByRole("group", { name: "Options" }))
    .getAllByRole("button")
    .map((button) => button.textContent);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("measures a row when it is added or remounted", () => {
  const width = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(widthForThree);
  const { rerender } = render(<PagedOptions visible={false} />);

  rerender(<PagedOptions visible />);
  expect(options()).toEqual(["One", "Two", "Three"]);

  rerender(<PagedOptions visible={false} />);
  width.mockReturnValue(STATUS_TAB_WIDTH);
  rerender(<PagedOptions visible />);
  expect(options()).toEqual(["One"]);
});

it("fills the last page when the active sort moves there and keeps the arrows usable", () => {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(widthForThree);
  const { rerender } = render(<PagedOptions visible />);

  rerender(<PagedOptions visible active={6} />);
  expect(options()).toEqual(["Five", "Six", "Seven"]);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(options()).toEqual(["One", "Two", "Three"]);
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(options()).toEqual(["Five", "Six", "Seven"]);
});
