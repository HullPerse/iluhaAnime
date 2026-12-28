import { useEffect, useState, type RefCallback } from "react";

import { STATUS_TAB_WIDTH } from "@/config/anilist/statuses.config";

export function usePagedRow(
  count: number,
  activeIndex: number,
): {
  rowRef: RefCallback<HTMLDivElement>;
  start: number;
  end: number;
  stepPage: (direction: 1 | -1) => void;
} {
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  const [perPage, setPerPage] = useState<number>(4);
  const [page, setPage] = useState<number>(0);
  const pageCount = Math.max(1, Math.ceil(count / perPage));
  const safePage = Math.min(page, pageCount - 1);
  const start = Math.min(safePage * perPage, Math.max(0, count - perPage));

  useEffect(() => {
    if (!row) return;

    const update = () => {
      const width = row.clientWidth;

      if (width > 0) {
        setPerPage(Math.max(1, Math.floor((width + 4) / (STATUS_TAB_WIDTH + 4))));
      }
    };

    update();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(row);

    return () => observer.disconnect();
  }, [row]);

  useEffect(() => {
    setPage(Math.floor(Math.max(0, activeIndex) / perPage));
  }, [activeIndex, perPage]);

  return {
    rowRef: setRow,
    start,
    end: start + perPage,
    stepPage: (direction) => {
      setPage((safePage + direction + pageCount) % pageCount);
    },
  };
}
