import type { BigRoadGridCell, RoadGrid } from "../roads/types.js";
import { bigRoadCellAriaLabel } from "./roads/road-aria.js";
import { RoadCell, RoadDisc, RoadFrame, RoadLetter } from "./roads/RoadSvg.js";
import "./mini-big-road.css";

interface MiniBigRoadProps {
  grid: RoadGrid<BigRoadGridCell>;
  visibleCols?: number;
}

/** The last few columns of the big road, filling the phone's width. */
export function MiniBigRoad({ grid, visibleCols = 12 }: MiniBigRoadProps) {
  const startCol = Math.max(0, grid.cols - visibleCols);
  const rows = Math.max(grid.rows, 1);
  const shownCols = Math.max(grid.cols - startCol, 0);

  return (
    <div class="mini-big-road" data-testid="mini-big-road">
      <RoadFrame cols={visibleCols} rows={rows} fluid class="mini-big-road__svg">
        {Array.from({ length: rows }, (_, row) =>
          Array.from({ length: shownCols }, (_, ci) => {
            const col = startCol + ci;
            const cell = grid.cells[row]?.[col];
            if (!cell || cell.kind === "empty") return null;
            return (
              <RoadCell key={`${row}-${col}`} row={row} col={ci} label={bigRoadCellAriaLabel(cell)}>
                {cell.kind === "result" ? (
                  <RoadDisc tone={cell.side} r={0.38} class="mini-big-road__dot" />
                ) : (
                  <RoadLetter text={String(cell.count)} size={0.5} tone="T" />
                )}
              </RoadCell>
            );
          }),
        )}
      </RoadFrame>
    </div>
  );
}
