import type { ComponentChildren } from "preact";
import "./road-svg.css";

/**
 * Baccarat roads are drawn as SVG: one unit square per cell, so a road is exactly
 * `cols × rows` in its viewBox and scales with --road-cell-size (or its box) with no
 * blur and no pixel sizes. Marks are drawn in cell units by the components below.
 */

function gridLines(cols: number, rows: number): string {
  const parts: string[] = [];
  for (let c = 0; c <= cols; c++) parts.push(`M${c} 0V${rows}`);
  for (let r = 0; r <= rows; r++) parts.push(`M0 ${r}H${cols}`);
  return parts.join("");
}

export interface RoadFrameProps {
  cols: number;
  rows: number;
  /** Fill the width of the box instead of sizing cells from --road-cell-size. */
  fluid?: boolean;
  class?: string;
  children: ComponentChildren;
}

export function RoadFrame({
  cols,
  rows,
  fluid = false,
  class: extraClass,
  children,
}: RoadFrameProps) {
  return (
    <svg
      class={`road-svg${fluid ? " road-svg--fluid" : ""}${extraClass ? ` ${extraClass}` : ""}`}
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="xMinYMin meet"
      style={{ "--road-cols": String(cols), "--road-rows": String(rows) }}
      focusable="false"
    >
      <path class="road-svg__lines" d={gridLines(cols, rows)} />
      {children}
    </svg>
  );
}

export interface RoadCellProps {
  row: number;
  col: number;
  label: string;
  testId?: string;
  occupied?: boolean;
  /** Just added: the mark grows in (skipped under reduced motion). */
  isNew?: boolean;
  class?: string;
  children?: ComponentChildren;
}

/**
 * One cell. Its box covers the whole cell, so the cell can be measured on screen
 * (the win trail animation aims at cell centres); data-row and data-col locate it.
 */
export function RoadCell({
  row,
  col,
  label,
  testId,
  occupied = false,
  isNew = false,
  class: extraClass,
  children,
}: RoadCellProps) {
  return (
    <g
      class={`road-cell${extraClass ? ` ${extraClass}` : ""}`}
      transform={`translate(${col} ${row})`}
      data-row={row}
      data-col={col}
      aria-label={label}
      {...(occupied ? { "data-cell": "occupied" } : {})}
      {...(testId ? { "data-testid": testId } : {})}
    >
      <rect class="road-cell__box" width="1" height="1" />
      {children && (
        <g class={`road-cell__mark${isNew ? " road-cell__mark--enter" : ""}`}>{children}</g>
      )}
    </g>
  );
}

/** Colour of a mark: a side (P, B, T) or a derived-road colour (red, blue). */
export type RoadTone = "P" | "B" | "T" | "red" | "blue";

/** A centred letter, sized as a fraction of the cell. */
export function RoadLetter({
  text,
  size = 0.5,
  tone,
}: {
  text: string;
  size?: number;
  tone?: RoadTone;
}) {
  return (
    <text
      class={`road-letter${tone ? ` road-ink--${tone}` : ""}`}
      x="0.5"
      y="0.5"
      dy="0.35em"
      text-anchor="middle"
      font-size={size}
    >
      {text}
    </text>
  );
}

/** Filled disc (bead plate, small road, mini road). */
export function RoadDisc({
  tone,
  r = 0.42,
  class: extraClass,
}: {
  tone: RoadTone;
  r?: number;
  class?: string;
}) {
  return (
    <circle
      class={`road-fill--${tone}${extraClass ? ` ${extraClass}` : ""}`}
      cx="0.5"
      cy="0.5"
      r={r}
    />
  );
}

/** Hollow ring (big road, big eye boy). */
export function RoadRing({ tone, width = 0.11 }: { tone: RoadTone; width?: number }) {
  return (
    <circle
      class={`road-stroke--${tone}`}
      cx="0.5"
      cy="0.5"
      r={0.42 - width / 2}
      fill="none"
      stroke-width={width}
    />
  );
}

/** Diagonal slash, bottom-left to top-right (ties, cockroach pig). */
export function RoadSlash({
  tone,
  width = 0.09,
  inset = 0.18,
}: {
  tone: RoadTone;
  width?: number;
  inset?: number;
}) {
  return (
    <line
      class={`road-stroke--${tone}`}
      x1={inset}
      y1={1 - inset}
      x2={1 - inset}
      y2={inset}
      stroke-width={width}
      stroke-linecap="round"
    />
  );
}

/** Pair marker: a small dot in a corner (banker top-left, player bottom-right). */
export function RoadPairDot({ side }: { side: "P" | "B" }) {
  const at = side === "B" ? 0.17 : 0.83;
  return <circle class={`road-fill--${side} road-pair-dot`} cx={at} cy={at} r="0.12" />;
}
