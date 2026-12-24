import type { Point } from "./measure-path.js";
import type { TimelinePhase } from "./scheduler.js";

const CHIP_CAP = 60;

/** Eight edge spots: the ring's circumference (2π × 9) split into 16 equal dashes and gaps. */
const SPOT_DASH = `${(Math.PI * 18) / 16} ${(Math.PI * 18) / 16}`;

function chipCount(intensity: 1 | 2 | 3): number {
  return Math.min(CHIP_CAP, 6 + intensity * 6);
}

export interface ChipsSegmentProps {
  color: string;
  intensity: 1 | 2 | 3;
  durationMs: number;
  anchor: Point;
  phase: TimelinePhase;
}

export function ChipsSegment({ color, intensity, durationMs, anchor, phase }: ChipsSegmentProps) {
  const count = chipCount(intensity);
  const chips = Array.from({ length: count }, (_, i) => i);

  return (
    <div
      class="animation-layer__chips"
      data-style="chips"
      data-phase={phase}
      aria-hidden="true"
      style={{
        "--anim-color": color,
        "--anim-duration": `${durationMs}ms`,
        "--chip-origin-x": `${anchor.x}px`,
        "--chip-origin-y": `${anchor.y}px`,
      }}
    >
      {chips.map((i) => (
        <svg
          key={i}
          class="animation-layer__chip"
          viewBox="0 0 24 24"
          style={{ animationDelay: `${(i / count) * durationMs * 0.35}ms` }}
        >
          <circle class="animation-layer__chip-face" cx="12" cy="12" r="11" />
          <circle
            class="animation-layer__chip-spots"
            cx="12"
            cy="12"
            r="9"
            stroke-width="3.2"
            stroke-dasharray={SPOT_DASH}
          />
          <circle class="animation-layer__chip-inlay" cx="12" cy="12" r="5.5" stroke-width="0.8" />
        </svg>
      ))}
    </div>
  );
}
