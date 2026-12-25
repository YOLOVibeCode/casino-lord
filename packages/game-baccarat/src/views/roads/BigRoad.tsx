import type { BigRoadGridCell, RoadGrid } from "../../roads/types.js";
import { bigRoadCellAriaLabel } from "./road-aria.js";
import { useRoadScroll } from "./road-scroll.js";
import { RoadCell, RoadFrame, RoadLetter, RoadPairDot, RoadRing, RoadSlash } from "./RoadSvg.js";
import "./road-grid.css";

interface BigRoadProps {
  grid: RoadGrid<BigRoadGridCell>;
  newColCount?: number;
}

/** The big road's mark for one cell; shared with the mini road on the phone. */
export function BigRoadMark({ cell }: { cell: BigRoadGridCell }) {
  if (cell.kind === "empty") return null;
  if (cell.kind === "leading-tie") {
    return (
      <>
        <circle
          class="road-stroke--T"
          cx="0.5"
          cy="0.5"
          r="0.36"
          fill="none"
          stroke-width="0.08"
          stroke-dasharray="0.14 0.09"
        />
        <RoadSlash tone="T" />
        {cell.count > 1 && <RoadLetter text={String(cell.count)} size={0.34} tone="T" />}
      </>
    );
  }
  return (
    <>
      <RoadRing tone={cell.side} />
      <RoadLetter text={cell.side} size={0.38} tone={cell.side} />
      {cell.ties > 0 && <RoadSlash tone="T" />}
      {cell.ties > 1 && (
        <text class="road-letter road-ink--T" x="0.97" y="0.3" text-anchor="end" font-size="0.32">
          {cell.ties}
        </text>
      )}
      {cell.bankerPair && <RoadPairDot side="B" />}
      {cell.playerPair && <RoadPairDot side="P" />}
    </>
  );
}

export function BigRoad({ grid, newColCount = 0 }: BigRoadProps) {
  const { ref } = useRoadScroll(grid.cols);
  const cols = Math.max(grid.cols, 1);

  return (
    <div class="road-grid big-road" data-testid="big-road" ref={ref}>
      <RoadFrame cols={cols} rows={grid.rows}>
        {Array.from({ length: grid.rows }, (_, row) =>
          Array.from({ length: cols }, (_, col) => {
            const cell = grid.cells[row]?.[col];
            return (
              <RoadCell
                key={`${row}-${col}`}
                row={row}
                col={col}
                isNew={newColCount > 0 && col >= grid.cols - newColCount}
                occupied={Boolean(cell)}
                testId={`big-road-cell-${row}-${col}`}
                label={cell ? bigRoadCellAriaLabel(cell) : "Empty big road cell"}
              >
                {cell && <BigRoadMark cell={cell} />}
              </RoadCell>
            );
          }),
        )}
      </RoadFrame>
    </div>
  );
}
