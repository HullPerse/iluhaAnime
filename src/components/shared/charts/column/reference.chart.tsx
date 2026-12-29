import type { ColumnReferenceProps } from "@/types/core/chart/column";

export function ColumnReferenceLine({ reference, xFor, plot, domainSpan }: ColumnReferenceProps) {
  if (!reference || domainSpan <= 0) return null;

  return (
    <g>
      <line
        x1={plot.left + xFor(reference.value) * plot.width}
        x2={plot.left + xFor(reference.value) * plot.width}
        y1={plot.top}
        y2={plot.top + plot.height}
        stroke="var(--color-highlight)"
        strokeWidth={1}
        strokeDasharray="3 2"
      />
      {reference.label && (
        <text
          x={plot.left + xFor(reference.value) * plot.width + 3}
          y={plot.top + 8}
          className="windows95-font fill-highlight"
          fontSize={9}
        >
          {reference.label}
        </text>
      )}
    </g>
  );
}
