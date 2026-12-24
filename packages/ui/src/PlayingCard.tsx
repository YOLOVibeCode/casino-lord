import { useId } from "preact/hooks";
import { cardName, isRedSuit, SuitPaths } from "./SuitShape.js";
import "./playing-card.css";

/** Card ranks and court letters are text in the system font (fonts are vector). */
const RANK_FONT =
  "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export function playingCardLabel(
  rank?: string,
  suit?: string | null,
  faceDown = false,
  empty = false,
): string {
  if (empty) return "Empty card";
  if (faceDown) return "Face-down card";
  return cardName(rank, suit);
}

export type PlayingCardSize = "sm" | "md" | "lg" | "xl";

export interface PlayingCardProps {
  rank?: string;
  suit?: string | null;
  faceDown?: boolean;
  empty?: boolean;
  size?: PlayingCardSize;
  highlight?: boolean;
  label?: string;
  class?: string;
  testId?: string;
}

/** Rank over suit, in the top-left corner of a 70×100 card. */
function Corner({ rank, suit }: { rank: string; suit: string | null }) {
  return (
    <g>
      <text
        x="11.5"
        y="21"
        text-anchor="middle"
        fill="currentColor"
        font-size={rank.length > 1 ? 16 : 20}
        font-weight="800"
        font-family={RANK_FONT}
      >
        {rank}
      </text>
      <g transform="translate(4.5 24.5) scale(0.58)">
        <SuitPaths suit={suit} />
      </g>
    </g>
  );
}

function Centre({ rank, suit }: { rank: string; suit: string | null }) {
  if (rank === "J" || rank === "Q" || rank === "K") {
    return (
      <g>
        <rect
          x="19"
          y="27"
          width="32"
          height="46"
          rx="4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
        />
        <text
          x="35"
          y="54"
          text-anchor="middle"
          fill="currentColor"
          font-size="28"
          font-weight="800"
          font-family={RANK_FONT}
        >
          {rank}
        </text>
        <g transform="translate(28.4 57.5) scale(0.55)">
          <SuitPaths suit={suit} />
        </g>
      </g>
    );
  }
  if (!suit) {
    return (
      <text
        x="35"
        y="60"
        text-anchor="middle"
        fill="currentColor"
        font-size="30"
        font-weight="800"
        font-family={RANK_FONT}
      >
        {rank}
      </text>
    );
  }
  // One big pip, larger for the ace: readable at the smallest card size.
  const size = rank === "A" ? 42 : 36;
  const offset = (s: number, centre: number) => centre - s / 2;
  return (
    <g transform={`translate(${offset(size, 35)} ${offset(size, 50)}) scale(${size / 24})`}>
      <SuitPaths suit={suit} />
    </g>
  );
}

export function PlayingCard({
  rank,
  suit = null,
  faceDown = false,
  empty = false,
  size = "md",
  highlight = false,
  label,
  class: extraClass,
  testId,
}: PlayingCardProps) {
  // Unique per card, so two cards on one page never share a pattern id.
  const latticeId = `playing-card-lattice-${useId()}`;
  const aria = label ?? playingCardLabel(rank, suit, faceDown, empty);
  const classes = [
    "playing-card",
    `playing-card--${size}`,
    isRedSuit(suit) ? "playing-card--red" : "playing-card--black",
    highlight ? "playing-card--highlight" : "",
    empty ? "playing-card--empty" : "",
    extraClass ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  const shownRank = rank ?? "";

  return (
    <span
      class={classes}
      role="img"
      aria-label={aria}
      {...(testId ? { "data-testid": testId } : {})}
    >
      <svg viewBox="0 0 70 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        {empty ? (
          <rect
            class="playing-card__slot"
            x="1.5"
            y="1.5"
            width="67"
            height="97"
            rx="6"
            stroke-width="1.5"
            stroke-dasharray="4 3"
          />
        ) : faceDown ? (
          <>
            <defs>
              <pattern
                id={latticeId}
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect class="playing-card__back" width="8" height="8" />
                <path class="playing-card__lattice" d="M0 0 L8 8 M8 0 L0 8" stroke-width="0.7" />
              </pattern>
            </defs>
            <rect
              class="playing-card__back playing-card__back-edge"
              x="1"
              y="1"
              width="68"
              height="98"
              rx="6"
              stroke-width="2"
            />
            <rect x="6" y="6" width="58" height="88" rx="3" fill={`url(#${latticeId})`} />
            <circle
              class="playing-card__back playing-card__back-edge"
              cx="35"
              cy="50"
              r="11"
              stroke-width="1.4"
            />
            <g class="playing-card__back-mark" transform="translate(27.5 42.5) scale(0.625)">
              <SuitPaths suit="S" />
            </g>
          </>
        ) : (
          <>
            <rect
              class="playing-card__face"
              x="1"
              y="1"
              width="68"
              height="98"
              rx="6"
              stroke-width="1.4"
            />
            <Corner rank={shownRank} suit={suit} />
            <g transform="rotate(180 35 50)">
              <Corner rank={shownRank} suit={suit} />
            </g>
            <Centre rank={shownRank} suit={suit} />
          </>
        )}
      </svg>
    </span>
  );
}
