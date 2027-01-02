import { describe, expect, it } from "vite-plus/test";

import { enqueueMangaPage } from "@/lib/manga/page.queue.utils";

describe("enqueueMangaPage", () => {
  it("drains pages in ascending order and keeps equal-page insertion order", async () => {
    const order: string[] = [];
    const pending = [
      enqueueMangaPage("order", 3, async () => {
        order.push("3");
      }),
      enqueueMangaPage("order", 1, async () => {
        order.push("1-first");
      }),
      enqueueMangaPage("order", 2, async () => {
        order.push("2");
      }),
      enqueueMangaPage("order", 1, async () => {
        order.push("1-second");
      }),
      enqueueMangaPage("order", 3, async () => {
        order.push("3-second");
      }),
    ];

    await Promise.all(pending);

    expect(order).toEqual(["1-first", "1-second", "2", "3", "3-second"]);
  });

  it("runs one page task at a time per queue key", async () => {
    let active = 0;
    let maxActive = 0;
    const order: number[] = [];
    const run = async (page: number) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      order.push(page);
      await Promise.resolve();
      active -= 1;

      return page;
    };

    const results = await Promise.all([
      enqueueMangaPage("serial", 2, () => run(2)),
      enqueueMangaPage("serial", 1, () => run(1)),
      enqueueMangaPage("serial", 3, () => run(3)),
    ]);

    expect(results).toEqual([2, 1, 3]);
    expect(order).toEqual([1, 2, 3]);
    expect(maxActive).toBe(1);
  });

  it("rejects only the failed task and continues draining later pages", async () => {
    const order: string[] = [];
    const failed = enqueueMangaPage("failure", 2, async () => {
      order.push("2");
      throw new Error("page failed");
    });
    const next = enqueueMangaPage("failure", 1, async () => {
      order.push("1");

      return "ok";
    });

    await expect(failed).rejects.toThrow("page failed");
    expect(await next).toBe("ok");
    expect(order).toEqual(["1", "2"]);
  });
});
