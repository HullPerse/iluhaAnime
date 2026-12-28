import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";

import * as mangaApi from "@/api/manga.api";
import { IpcError } from "@/lib/core/system/ipc.error.utils";
import { catalogBrowseQuery } from "@/lib/manga/catalog.browse.utils";
import { novelChapterQuery } from "@/lib/manga/reader.query.utils";
import { mockInvoke } from "@/tests/mocks";

const chapter: mangaApi.MangaReaderInput = {
  source: "ranobelib",
  mangaId: "novel",
  chapterId: "chapter",
  number: "1",
  volume: "1",
  branch: null,
};

const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });

afterEach(() => {
  client.clear();
  vi.restoreAllMocks();
});

it("opens a RanobeLib chapter after a transient network failure", async () => {
  const content: Awaited<ReturnType<typeof mangaApi.openNovelChapter>> = {
    blocks: [{ kind: "text", text: "Chapter text" }],
    images: null,
  };
  const open = vi
    .spyOn(mangaApi, "openNovelChapter")
    .mockRejectedValueOnce(new IpcError("Network", "Network"))
    .mockResolvedValueOnce(content);

  await expect(client.fetchQuery(novelChapterQuery(chapter, false))).resolves.toEqual(content);
  expect(open).toHaveBeenCalledTimes(2);
});

it("loads the RanobeLib catalog after a rate limit error", async () => {
  const page = { items: [], hasNext: false };
  mockInvoke
    .mockRejectedValueOnce({ code: "RateLimited", message: "RateLimited" })
    .mockResolvedValueOnce(page);

  await expect(
    client.fetchQuery(catalogBrowseQuery("ranobelib", "", 1, {}, false, false)),
  ).resolves.toEqual(page);
  expect(mockInvoke.mock.calls.filter(([command]) => command === "manga_catalog")).toHaveLength(2);
});

it.each([
  { source: "ranobelib", code: "Network", attempts: 2 },
  { source: "ranobelib", code: "Blocked", attempts: 1 },
  { source: "ranobelib", code: "Parse", attempts: 1 },
  { source: "mangalib", code: "Network", attempts: 2 },
] satisfies readonly {
  source: Parameters<typeof catalogBrowseQuery>[0];
  code: string;
  attempts: number;
}[])("makes $attempts catalog attempts for $source on $code", async (scenario) => {
  const { source, code, attempts } = scenario;
  const error = new IpcError(code, code);
  const browse = vi.spyOn(mangaApi, "fetchMangaCatalog").mockRejectedValue(error);

  await expect(
    client.fetchQuery(catalogBrowseQuery(source, "", 1, {}, false, false)),
  ).rejects.toEqual(error);
  expect(browse).toHaveBeenCalledTimes(attempts);
});
