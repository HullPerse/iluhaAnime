import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";

import { MangaCover } from "@/routes/components/manga/cover.manga";

afterEach(cleanup);

it("clears the previous mosaic when the cover changes or is missing", () => {
  const client = new QueryClient();
  const view = (src: string | null) => (
    <QueryClientProvider client={client}>
      <MangaCover src={src} mosaic />
    </QueryClientProvider>
  );
  const { container, rerender } = render(view("/first.png"));
  const firstCanvas = container.querySelector("canvas");
  expect(firstCanvas).toBeInstanceOf(HTMLCanvasElement);

  rerender(view("/second.png"));

  expect(firstCanvas?.isConnected).toBe(false);
  expect(container.querySelector("canvas")).toBeInstanceOf(HTMLCanvasElement);

  rerender(view(null));

  expect(container.querySelector("canvas")).toBeNull();
});
