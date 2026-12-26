import { afterEach, describe, expect, it } from "vite-plus/test";

import { ignoreTabCycle, focusTreeSibling, stepTabId } from "@/lib/ui/tabsHotkeys.utils";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("stepTabId", () => {
  it("steps forward and wraps around", () => {
    expect(stepTabId(["a", "b", "c"], "b", 1)).toBe("c");
    expect(stepTabId(["a", "b", "c"], "c", 1)).toBe("a");
  });
});

describe("ignoreTabCycle", () => {
  function press(target: EventTarget): KeyboardEvent {
    const event = new KeyboardEvent("keydown", { code: "BracketLeft", shiftKey: true });
    target.dispatchEvent(event);

    return event;
  }

  it("ignores text entry targets", () => {
    const input = document.createElement("input");
    document.body.append(input);
    expect(ignoreTabCycle(press(input))).toBe(true);
    const area = document.createElement("textarea");
    document.body.append(area);
    expect(ignoreTabCycle(press(area))).toBe(true);
  });

  it("accepts focused buttons and checkboxes", () => {
    const button = document.createElement("button");
    document.body.append(button);
    expect(ignoreTabCycle(press(button))).toBe(false);
    const check = document.createElement("input");
    check.setAttribute("type", "checkbox");
    document.body.append(check);
    expect(ignoreTabCycle(press(check))).toBe(false);
  });

  it("ignores open layers", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.getBoundingClientRect = () => ({ width: 100, height: 100 }) as DOMRect;
    const button = document.createElement("button");
    dialog.append(button);
    document.body.append(dialog);
    expect(ignoreTabCycle(press(button))).toBe(true);
  });
});

describe("focusTreeSibling", () => {
  function tree(paths: string[]): { root: HTMLElement; rows: HTMLElement[] } {
    const root = document.createElement("div");
    root.dataset.treeRoot = "";
    const rows = paths.map((path) => {
      const row = document.createElement("div");
      row.dataset.treeRow = "";
      row.dataset.treePath = path;
      row.tabIndex = -1;
      root.append(row);

      return row;
    });
    document.body.append(root);

    return { root, rows };
  }

  it("focuses the Nth sibling of the row folder", () => {
    const { rows } = tree(["d/a", "d/b", "d/c"]);
    expect(focusTreeSibling(rows[0], 2)).toBe(true);
    expect(document.activeElement).toBe(rows[1]);
  });

  it("stays inside one folder", () => {
    const { rows } = tree(["d/a", "d/b", "other/c"]);
    expect(focusTreeSibling(rows[0], 5)).toBe(true);
    expect(document.activeElement).toBe(rows[1]);
  });

  it("reports failure without a path or root", () => {
    const orphan = document.createElement("div");
    orphan.dataset.treeRow = "";
    document.body.append(orphan);
    expect(focusTreeSibling(orphan, 1)).toBe(false);
  });
});
