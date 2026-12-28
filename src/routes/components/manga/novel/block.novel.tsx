import type { ReactNode } from "react";

import { createDispatch } from "@hullperse/hp_utils/match";
import { NovelImage } from "@/routes/components/manga/novel/image.novel";
import type { NovelImageActions, NovelNode } from "@/types/manga/novel";

function childrenOf(
  node: NovelNode,
  manifest: string | null,
  imageActions: NovelImageActions | undefined,
): ReactNode {
  return node.children?.map((child, index) => (
    <NovelBlock key={index} node={child} manifest={manifest} imageActions={imageActions} />
  ));
}

const renderBlock = createDispatch<
  [node: NovelNode, manifest: string | null, imageActions: NovelImageActions | undefined],
  ReactNode,
  NovelNode["kind"]
>()
  .cases({
    text: (node) => node.text,
    break: () => <br />,
    divider: () => <hr />,
    image: (node, manifest, imageActions) =>
      manifest && node.image !== undefined ? (
        <NovelImage
          key={manifest}
          manifest={manifest}
          index={node.image}
          sourceUrl={node.image_url}
          alt={node.text}
          actions={imageActions}
        />
      ) : null,
    paragraph: (node, manifest, imageActions) => <p>{childrenOf(node, manifest, imageActions)}</p>,
    group: (node, manifest, imageActions) => <div>{childrenOf(node, manifest, imageActions)}</div>,
    caption: (node, manifest, imageActions) => <p>{childrenOf(node, manifest, imageActions)}</p>,
    heading: (node, manifest, imageActions) => <h2>{childrenOf(node, manifest, imageActions)}</h2>,
    bold: (node, manifest, imageActions) => (
      <strong>{childrenOf(node, manifest, imageActions)}</strong>
    ),
    italic: (node, manifest, imageActions) => <em>{childrenOf(node, manifest, imageActions)}</em>,
    strike: (node, manifest, imageActions) => <s>{childrenOf(node, manifest, imageActions)}</s>,
    superscript: (node, manifest, imageActions) => (
      <sup>{childrenOf(node, manifest, imageActions)}</sup>
    ),
    quote: (node, manifest, imageActions) => (
      <blockquote>{childrenOf(node, manifest, imageActions)}</blockquote>
    ),
    bulletList: (node, manifest, imageActions) => (
      <ul>{childrenOf(node, manifest, imageActions)}</ul>
    ),
    orderedList: (node, manifest, imageActions) => (
      <ol>{childrenOf(node, manifest, imageActions)}</ol>
    ),
    listItem: (node, manifest, imageActions) => <li>{childrenOf(node, manifest, imageActions)}</li>,
    pre: (node, manifest, imageActions) => <pre>{childrenOf(node, manifest, imageActions)}</pre>,
    reference: (node, manifest, imageActions) => (
      <span>{childrenOf(node, manifest, imageActions)}</span>
    ),
  })
  .exhaustive();

export function NovelBlock({
  node,
  manifest,
  imageActions,
}: {
  node: NovelNode;
  manifest: string | null;
  imageActions?: NovelImageActions | undefined;
}) {
  return renderBlock(node.kind, node, manifest, imageActions);
}
