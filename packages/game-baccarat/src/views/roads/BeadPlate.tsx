import type { BeadCell, RoadGrid } from "../../roads/types.js";
import { beadCellAriaLabel } from "./road-aria.js";
import { useRoadScroll } from "./road-scroll.js";
import { RoadCell, RoadDisc, RoadFrame, RoadLetter, RoadPairDot } from "./RoadSvg.js";
import "./road-grid.css";

interface BeadPlateProps {
  grid: RoadGrid<BeadCell>;
  newColCount?: number;
}

export function BeadPlate({ grid, newColCount = 0 }: BeadPlateProps) {
  const { ref } = useRoadScroll(grid.cols);
  const cols = Math.max(grid.cols, 1);

  return (
    <div class="road-grid bead-plate" data-testid="bead-plate" ref={ref}>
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
                label={cell ? beadCellAriaLabel(cell) : "Empty bead cell"}
              >
                {cell?.kind === "result" && (
                  <>
                    <RoadDisc tone={cell.outcome} />
                    <RoadLetter text={cell.outcome} size={0.52} />
                    {cell.bankerPair && <RoadPairDot side="B" />}
                    {cell.playerPair && <RoadPairDot side="P" />}
                  </>
                )}
              </RoadCell>
            );
          }),
        )}
      </RoadFrame>
    </div>
  );
}
