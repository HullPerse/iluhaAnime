import type { ReactNode } from "react";

import { createMatch } from "@hullperse/hp_utils/match";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import type { DescRenderCtx } from "@/types/search/description.render";
import type { DescriptionBlock } from "@/types/torrent/torrent";

import { DescriptionLink } from "@/routes/components/search/default/details/description.link.details";
import { DescriptionSpoiler } from "@/routes/components/search/default/details/description.spoiler.details";

const getRenderer = createMatch<DescriptionBlock["kind"]>().exhaustive<
  Record<
    DescriptionBlock["kind"],
    (block: DescriptionBlock, index: number, context: DescRenderCtx) => ReactNode
  >
>({
  heading: (block) =>
    block.kind === "heading" && (
      <h4 className="windows95-text mt-1 text-center text-sm font-bold wrap-break-word first:mt-0">
        {block.text}
      </h4>
    ),
  field: (block) =>
    block.kind === "field" && (
      <p className="windows95-text text-xs wrap-break-word">
        <strong>{block.label}: </strong>
        {block.value}
      </p>
    ),
  image: (block, _index, context) =>
    block.kind === "image" && (
      <Button
        variant="bare"
        size="none"
        hint={context.openImageLabel}
        className="windows95-border mx-auto block max-w-full cursor-zoom-in p-0 hover:brightness-110"
        onClick={() => context.onZoom(block.src)}
      >
        <ImageComponent
          src={block.src}
          alt=""
          className="max-h-56 w-auto max-w-full"
          type="contain"
        />
      </Button>
    ),
  spoiler: (block, index, context) =>
    block.kind === "spoiler" && (
      <DescriptionSpoiler
        index={index}
        title={block.title}
        body={block.body}
        open={context.openSpoilers.has(index)}
        onToggle={context.handleToggleSpoiler}
      />
    ),
  code: (block) =>
    block.kind === "code" && (
      <pre className="windows95-border bg-surface overflow-auto p-1.5 font-mono text-xs whitespace-pre-wrap">
        {block.text}
      </pre>
    ),
  link: (block) => block.kind === "link" && <DescriptionLink text={block.text} href={block.href} />,
  text: (block) =>
    block.kind === "text" && (
      <p className="windows95-text text-xs wrap-break-word whitespace-pre-wrap">{block.text}</p>
    ),
});

export const renderDescBlock = (
  block: DescriptionBlock,
  index: number,
  context: DescRenderCtx,
): ReactNode => {
  return getRenderer(block.kind)(block, index, context);
};
