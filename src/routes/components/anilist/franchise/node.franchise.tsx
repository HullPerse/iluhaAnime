import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { cn } from "cn";
import { memo, type ReactNode } from "react";

import { IMG_H, NODE_BORDER_COLORS, NODE_H, NODE_W } from "@/config/graphics/graph.config";
import { useI18n } from "@/hooks/i18n.hook";
import { formatShort } from "@/lib/graphics/graph.utils";
import { enterOrSpace } from "@/lib/ui/keyboard.utils";
import { aggregateLabel, nodeTooltip } from "@/lib/anilist/franchise.node.utils";
import type { FranchiseNode } from "@/types/anilist/anilist";

function nodeMenu(
  node: FranchiseNode,
  isRoot: boolean,
  onRelated: ((id: number) => void) | undefined,
  card: ReactNode,
) {
  if (node.id < 0) return card;

  return (
    <AniListMediaMenu
      media={{ ...node, media_type: node.media_type === "MANGA" ? "MANGA" : "ANIME" }}
      onOpen={isRoot || !onRelated ? undefined : () => onRelated(node.id)}
    >
      {card}
    </AniListMediaMenu>
  );
}

const FranNode = memo(
  ({
    node,
    x,
    y,
    isRoot,
    onRelated,
    onMouseDown,
    id: elementId,
    dimmed = false,
    relationType,
    dims = { w: NODE_W, h: NODE_H, imgH: IMG_H },
  }: {
    node: FranchiseNode;
    x: number;
    y: number;
    isRoot: boolean;
    onRelated?: (id: number) => void;
    onMouseDown?: (e: React.MouseEvent, nodeId: number) => void;
    id?: string;
    dimmed?: boolean;
    relationType?: string;
    dims?: { w: number; h: number; imgH: number };
  }) => {
    const { t } = useI18n();
    const isAggregator = node.id < 0;
    const label = aggregateLabel(node, t);

    const card = (
      <div
        id={elementId}
        role="button"
        tabIndex={0}
        onClick={() => {
          if (isRoot) return;
          onRelated?.(node.id);
        }}
        onMouseDown={(e) => onMouseDown?.(e, node.id)}
        onKeyDown={enterOrSpace(() => {
          if (isRoot) return;
          onRelated?.(node.id);
        })}
        title={nodeTooltip(node, label, isAggregator, t)}
        className={cn(
          "windows95-text windows95-active-border bg-primary absolute flex flex-col items-stretch overflow-hidden transition-opacity duration-150 select-none",
          isRoot ? "cursor-default" : "cursor-grab active:cursor-grabbing",
          dimmed && "opacity-30",
        )}
        style={{
          left: x,
          top: y,
          width: dims.w,
          height: dims.h,
          borderColor:
            !isRoot && relationType
              ? (NODE_BORDER_COLORS[relationType] ?? "var(--color-graph-pale)")
              : undefined,
        }}
      >
        {isRoot && <div className="bg-secondary h-0.5 w-full shrink-0" />}
        {isAggregator && (
          <div
            className="windows95-font bg-primary flex items-center justify-center text-center text-xs break-all"
            style={{
              height: dims.imgH,
              color: relationType
                ? (NODE_BORDER_COLORS[relationType] ?? "var(--color-graph-pale)")
                : "var(--color-graph-pale)",
            }}
          >
            {label}
          </div>
        )}
        {!isAggregator && node.cover_url && (
          <img
            src={node.cover_url}
            alt=""
            className="w-full object-cover"
            style={{ height: dims.imgH }}
            loading="lazy"
          />
        )}
        {!isAggregator && !node.cover_url && (
          <div
            className="bg-primary text-hint flex items-center justify-center text-xs"
            style={{ height: dims.imgH }}
          >
            -
          </div>
        )}
        {node.format && !isAggregator && (
          <span className="windows95-font absolute top-0 left-0 bg-black/70 px-0.5 text-xs leading-2 text-white">
            {formatShort(node.format)}
          </span>
        )}
        <div
          className={cn(
            "windows95-font flex items-center justify-between overflow-hidden px-1 leading-none",
            isRoot ? "bg-secondary text-title-text" : "bg-surface text-text",
          )}
          style={{ height: dims.h - dims.imgH }}
        >
          <span className="shrink-0 text-xs">{node.year ?? "?"}</span>
        </div>
      </div>
    );

    return nodeMenu(node, isRoot, onRelated, card);
  },
);

export { FranNode };
