import type { GameId } from "@casino-lord/core";
import { Chip, Die, PlayingCard } from "@casino-lord/ui";

const WHEEL_POCKETS = 12;

/** A small roulette wheel: alternating red and black pockets, one green, a gold hub. */
function WheelMark() {
  const slice = 360 / WHEEL_POCKETS;
  const point = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
  };
  return (
    <svg class="game-art__wheel" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle cx="50" cy="50" r="49" fill="var(--gold-accent, #ffc940)" />
      {Array.from({ length: WHEEL_POCKETS }, (_, i) => {
        const fill =
          i === 0 ? "var(--color-green, #1e8f4e)" : i % 2 ? "var(--color-red, #d7263d)" : "#16181d";
        const a0 = i * slice;
        const a1 = a0 + slice;
        return (
          <path
            key={i}
            d={`M50 50 L${point(a0, 45)} A45 45 0 0 1 ${point(a1, 45)} Z`}
            fill={fill}
            stroke="var(--gold-accent, #ffc940)"
            stroke-width="0.8"
          />
        );
      })}
      <circle cx="50" cy="50" r="24" fill="#0b4f34" stroke="var(--gold-accent, #ffc940)" />
      <circle cx="50" cy="50" r="7" fill="var(--gold-accent, #ffc940)" />
      <circle cx="50" cy="13" r="4" fill="#fff" />
    </svg>
  );
}

/** The picture on a game's start-page card: all vector, sized by the card. */
export function GameArt({ game }: { game: GameId }) {
  switch (game) {
    case "baccarat":
      return (
        <span class="game-art game-art--fan" aria-hidden="true">
          <PlayingCard rank="9" suit="H" size="md" />
          <PlayingCard rank="K" suit="S" size="md" />
        </span>
      );
    case "blackjack":
      return (
        <span class="game-art game-art--fan" aria-hidden="true">
          <PlayingCard rank="A" suit="S" size="md" />
          <PlayingCard rank="K" suit="H" size="md" />
          <Chip denom={100} size="md" />
        </span>
      );
    case "craps":
      return (
        <span class="game-art" aria-hidden="true">
          <Die face={5} size="md" />
          <Die face={2} size="md" />
        </span>
      );
    case "roulette":
      return (
        <span class="game-art" aria-hidden="true">
          <WheelMark />
        </span>
      );
    default:
      return null;
  }
}
