import type { DerivedCell, RoadGrid } from "../../roads/types.js";
import { derivedCellAriaLabel } from "./road-aria.js";
import { useRoadScroll } from "./road-scroll.js";
import { RoadCell, RoadDisc, RoadFrame, RoadRing, RoadSlash } from "./RoadSvg.js";
import "./road-grid.css";
import "./derived-road.css";

export type DerivedRoadVariant = "big-eye-boy" | "small-road" | "cockroach-pig";

interface DerivedRoadProps {
  grid: RoadGrid<DerivedCell>;
  variant: DerivedRoadVariant;
  predictions?: RoadGrid<DerivedCell>;
  label?: string;
  newColCount?: number;
}

function Mark({ cell, variant }: { cell: DerivedCell; variant: DerivedRoadVariant }) {
  if (cell.kind !== "mark") return null;
  switch (variant) {
    case "big-eye-boy":
      return <RoadRing tone={cell.colour} width={0.13} />;
    case "small-road":
      return <RoadDisc tone={cell.colour} r={0.38} />;
    case "cockroach-pig":
      return <RoadSlash tone={cell.colour} width={0.14} inset={0.16} />;
  }
}

export function DerivedRoad({
  grid,
  variant,
  predictions,
  label,
  newColCount = 0,
}: DerivedRoadProps) {
  const displayGrid = predictions ?? grid;
  const baseCols = grid.cols;
  const { ref, cols: totalCols } = useRoadScroll(displayGrid.cols, displayGrid.rows);

  return (
    <div class="derived-road" data-testid={`derived-road-${variant}`}>
      {label && <div class="derived-road__label">{label}</div>}
      <div class="road-grid" ref={ref}>
        <RoadFrame cols={totalCols} rows={displayGrid.rows}>
          {Array.from({ length: displayGrid.rows }, (_, row) =>
            Array.from({ length: totalCols }, (_, col) => {
              const cell = displayGrid.cells[row]?.[col];
              // Only the two columns after the road are predictions; past them is empty grid.
              const isPrediction =
                predictions !== undefined && col >= baseCols && col < displayGrid.cols;
              const predSide: "B" | "P" | undefined = isPrediction
                ? col === baseCols
                  ? "B"
                  : "P"
                : undefined;
              return (
                <RoadCell
                  key={`${row}-${col}`}
                  row={row}
                  col={col}
                  isNew={newColCount > 0 && col >= baseCols - newColCount && col < baseCols}
                  {...(isPrediction ? { class: "derived-road__prediction" } : {})}
                  label={
                    cell
                      ? derivedCellAriaLabel(cell, predSide)
                      : isPrediction
                        ? derivedCellAriaLabel({ kind: "empty" }, predSide)
                        : "Empty derived cell"
                  }
                >
                  {isPrediction && (
                    <rect
                      class="derived-road__prediction-box"
                      x="0.06"
                      y="0.06"
                      width="0.88"
                      height="0.88"
                      rx="0.12"
                    />
                  )}
                  {isPrediction && row === 0 && (
                    <text
                      class="road-letter derived-road__prediction-label"
                      x="0.5"
                      y="0.5"
                      dy="0.35em"
                      text-anchor="middle"
                      font-size="0.36"
                    >
                      {predSide === "B" ? "B?" : "P?"}
                    </text>
                  )}
                  {cell && <Mark cell={cell} variant={variant} />}
                </RoadCell>
              );
            }),
          )}
        </RoadFrame>
      </div>
    </div>
  );
}
