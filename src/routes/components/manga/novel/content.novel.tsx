import type { NovelImageActions } from "@/types/manga/novel";
import { useMemo } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { cn } from "cn";
import { readerPageFrames } from "@/config/manga/reader.config";
import type { NovelNode } from "@/types/manga/novel";
import { settingsAtoms } from "@/store/settings.store";
import { novelPageStyle } from "@/lib/manga/novel.appearance.utils";
import { NovelBlock } from "@/routes/components/manga/novel/block.novel";

function splitIllustrations(node: NovelNode): NovelNode[] {
  if (!node.children?.length) return [node];
  const children = node.children.flatMap(splitIllustrations);

  if (!children.some(({ kind }) => kind === "image")) return [node];
  const blocks: NovelNode[] = [];
  let text: NovelNode[] = [];

  for (const child of children) {
    if (child.kind !== "image") {
      text.push(child);
      continue;
    }

    if (text.length) blocks.push({ ...node, children: text });
    blocks.push(child);
    text = [];
  }

  if (text.length) blocks.push({ ...node, children: text });

  return blocks;
}

function novelPages(blocks: NovelNode[]) {
  const pages: { start: number; nodes: NovelNode[] }[] = [];
  let text: NovelNode[] = [];

  for (const [index, node] of blocks.flatMap(splitIllustrations).entries()) {
    if (node.kind !== "image") {
      text.push(node);
      continue;
    }

    if (text.length) pages.push({ start: index - text.length, nodes: text });
    pages.push({ start: index, nodes: [node] });
    text = [];
  }

  if (text.length) {
    const last = pages.at(-1);
    pages.push({ start: last ? last.start + last.nodes.length : 0, nodes: text });
  }

  return pages;
}

function NovelText({
  title,
  blocks,
  manifest,
  imageActions,
}: {
  title?: string;
  blocks: NovelNode[];
  manifest: string | null;
  imageActions?: NovelImageActions;
}) {
  const appearance = useCell(settingsAtoms.novelReader);
  const style = novelPageStyle(appearance);
  const pages = useMemo<{ start: number; nodes: NovelNode[] }[]>(
    () => novelPages(blocks),
    [blocks],
  );
  const firstText = pages.find((page) => page.nodes[0]?.kind !== "image");

  return pages.map((page) => {
    const nodes = page.nodes.map((node, index) => (
      <div key={page.start + index} data-novel-block>
        <NovelBlock node={node} manifest={manifest} imageActions={imageActions} />
      </div>
    ));

    if (page.nodes[0]?.kind === "image") return nodes;

    return (
      <article
        key={page.start}
        data-novel-text-page
        data-reader-page-shape
        style={style}
        className={cn(
          "mx-auto w-full px-[clamp(0.75rem,4vw,2.5rem)] py-5 wrap-anywhere select-text [&_blockquote]:my-4 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_h2]:my-5 [&_h2]:text-[1.25em] [&_h2]:font-bold [&_hr]:my-6 [&_hr]:opacity-40 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-7 [&_p]:my-(--novel-paragraph-gap) [&_p]:indent-(--novel-indent) [&_pre]:whitespace-pre-wrap [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-7",
          pages.length === 1 && "min-h-[calc(100dvh-5rem)]",
          readerPageFrames[appearance.frame ?? "none"],
        )}
      >
        {page === firstText && title && appearance.showTitle !== false && (
          <h1 className="mb-5 text-[1.5em] leading-tight font-bold">{title}</h1>
        )}
        {nodes}
      </article>
    );
  });
}

export default NovelText;
