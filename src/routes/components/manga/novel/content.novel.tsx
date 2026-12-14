import { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { fetchNovelImage } from "@/api/manga.api";
import { cn } from "cn";
import { readerPageFrames } from "@/config/manga/reader.config";
import { ipcErrorCode } from "@/lib/core/system/ipcError.utils";
import { Button } from "@/components/ui/button.component";
import { ReaderLoupe } from "@/routes/components/manga/reader/loupe.reader";
import { ReaderImageMenu } from "@/routes/components/manga/reader/imageMenu.reader";
import { useI18n } from "@/hooks/i18n.hook";
import type { NovelNode } from "@/schemas/manga.schema";
import { settingsAtoms } from "@/store/settings.store";
import { novelPageStyle } from "./appearance.novel";

type ImageActions = { openSource: () => void; refreshManifest: () => Promise<unknown> };

function NovelImage({
  manifest,
  index,
  sourceUrl,
  alt,
  actions,
}: {
  manifest: string;
  index: number;
  sourceUrl?: string | undefined;
  alt?: string | undefined;
  actions?: ImageActions | undefined;
}) {
  const { t } = useI18n();
  const appearance = useCell(settingsAtoms.novelReader);
  const { frame = "none", pageRadius = 0, imageBrightness = 100 } = appearance;
  const { backgroundColor, color } = novelPageStyle(appearance);
  const anchor = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<{ url: string; data: Blob }>();
  const [imageElement, setImageElement] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const element = anchor.current;

    if (!element) return;
    let active = true;
    let objectUrl: string | undefined;
    const load = () => {
      fetchNovelImage(manifest, index)
        .then((blob) => {
          if (!active) return;
          objectUrl = URL.createObjectURL(blob);
          setImage({ url: objectUrl, data: blob });

          return undefined;
        })
        .catch((failure: unknown) => {
          if (active) setError(ipcErrorCode(failure) ?? "Network");
        });
    };

    const observer =
      attempt > 0
        ? null
        : new IntersectionObserver(
            ([entry]) => {
              if (!entry?.isIntersecting) return;
              observer?.disconnect();
              load();
            },
            { rootMargin: "400px" }
          );

    if (observer) observer.observe(element);
    else load();

    return () => {
      active = false;
      observer?.disconnect();

      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, index, manifest]);

  function retry() {
    setError(undefined);
    setAttempt((value) => value + 1);
  }

  async function retryImage() {
    if (error !== "ExpiredPages" || !actions) {
      retry();

      return;
    }

    setRefreshing(true);
    await actions
      .refreshManifest()
      .then(retry)
      .catch((failure: unknown) => {
        setError(ipcErrorCode(failure) ?? "Network");
      })
      .finally(() => setRefreshing(false));
  }

  return (
    <span
      ref={anchor}
      data-novel-illustration-page={index}
      className={cn(
        "mx-auto grid w-full max-w-[52rem] place-items-center",
        !image && "min-h-[calc(100dvh-8rem)]"
      )}
    >
      {image ? (
        <ReaderImageMenu data={image.data}>
          <img
            ref={setImageElement}
            data-reader-page-shape
            src={image.url}
            alt={alt || t("manga.novel.image")}
            style={{ borderRadius: pageRadius, filter: `brightness(${imageBrightness}%)` }}
            className={cn(
              "mx-auto h-auto max-h-[calc(100dvh-9.5rem)] w-auto max-w-full object-contain",
              readerPageFrames[frame]
            )}
            onError={() => {
              setImage(undefined);
              setError("Parse");
            }}
          />
          <ReaderLoupe image={imageElement} />
        </ReaderImageMenu>
      ) : (
        error && (
          <span
            data-novel-illustration-error
            data-reader-page-shape
            style={{ backgroundColor, color, borderRadius: pageRadius }}
            className={cn(
              "grid w-full place-content-center gap-3 self-stretch overflow-hidden border border-dashed border-current/30 px-4 py-6 text-center font-sans",
              readerPageFrames[frame]
            )}
          >
            <span role="status" className="grid gap-1">
              <strong className="text-sm">{t("manga.novel.imageError")}</strong>
              {error === "Blocked" && (
                <span className="text-xs opacity-75">{t("manga.novel.imageBlocked")}</span>
              )}
              {error === "ImageLimitExceeded" && (
                <span className="text-xs opacity-75">{t("manga.novel.imageLimit")}</span>
              )}
            </span>
            <span className="flex flex-wrap justify-center gap-2 text-xs">
              <Button
                variant="ghost"
                className="border border-current/30 text-inherit hover:bg-current/10 focus-visible:outline-current"
                disabled={refreshing}
                onClick={retryImage}
              >
                {t("manga.search.retry")}
              </Button>
              {sourceUrl ? (
                <Button
                  variant="ghost"
                  className="text-inherit underline hover:bg-current/10 focus-visible:outline-current"
                  onClick={() =>
                    openUrl(sourceUrl).catch((failure: unknown) =>
                      reportBackgroundError("manga.novel-illustration", failure)
                    )
                  }
                >
                  {t("manga.novel.openSourceImage")}
                </Button>
              ) : (
                actions && (
                  <Button
                    variant="ghost"
                    className="text-inherit underline hover:bg-current/10 focus-visible:outline-current"
                    onClick={() => actions.openSource()}
                  >
                    {t("manga.novel.openSourceChapter")}
                  </Button>
                )
              )}
            </span>
          </span>
        )
      )}
    </span>
  );
}

const tags = {
  paragraph: "p",
  group: "div",
  caption: "p",
  heading: "h2",
  bold: "strong",
  italic: "em",
  strike: "s",
  superscript: "sup",
  quote: "blockquote",
  bulletList: "ul",
  orderedList: "ol",
  listItem: "li",
  pre: "pre",
  reference: "span",
} as const;

function NovelBlock({
  node,
  manifest,
  imageActions,
}: {
  node: NovelNode;
  manifest: string | null;
  imageActions?: ImageActions | undefined;
}) {
  switch (node.kind) {
    case "text": {
      return node.text;
    }

    case "break": {
      return <br />;
    }

    case "divider": {
      return <hr />;
    }

    case "image": {
      return manifest && node.image !== undefined ? (
        <NovelImage
          key={manifest}
          manifest={manifest}
          index={node.image}
          sourceUrl={node.image_url}
          alt={node.text}
          actions={imageActions}
        />
      ) : null;
    }

    default: {
      const Tag = tags[node.kind];

      return (
        <Tag>
          {node.children?.map((child, index) => (
            <NovelBlock key={index} node={child} manifest={manifest} imageActions={imageActions} />
          ))}
        </Tag>
      );
    }
  }
}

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

export default function NovelText({
  title,
  blocks,
  manifest,
  imageActions,
}: {
  title?: string;
  blocks: NovelNode[];
  manifest: string | null;
  imageActions?: ImageActions;
}) {
  const appearance = useCell(settingsAtoms.novelReader);
  const style = novelPageStyle(appearance);
  const pages = useMemo(() => novelPages(blocks), [blocks]);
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
          readerPageFrames[appearance.frame ?? "none"]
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
