import "./suit-shape.css";

/**
 * Card suits as vector shapes on a 24×24 grid. Used inside PlayingCard, in card text
 * ("7" + heart) and in the card picker, in place of the ♠♥♦♣ characters, which each
 * device draws differently (and some as colour emoji).
 */
export type SuitId = "S" | "H" | "D" | "C";

const SUIT_NAMES: Record<SuitId, string> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };

export function isSuitId(suit: unknown): suit is SuitId {
  return suit === "S" || suit === "H" || suit === "D" || suit === "C";
}

export function isRedSuit(suit: string | null | undefined): boolean {
  return suit === "H" || suit === "D";
}

export function suitName(suit: string | null | undefined): string {
  return isSuitId(suit) ? SUIT_NAMES[suit] : "";
}

const RANK_NAMES: Record<string, string> = {
  A: "Ace",
  K: "King",
  Q: "Queen",
  J: "Jack",
  T: "10",
};

/** "King of spades", "7 of hearts", "Ace" (no suit), "Card" (nothing known). */
export function cardName(rank: string | null | undefined, suit?: string | null): string {
  if (!rank) return "Card";
  const r = RANK_NAMES[rank] ?? rank;
  const s = suitName(suit);
  return s ? `${r} of ${s}` : r;
}

/** One path per suit, as separate shapes so overlaps never cancel out. */
const SUIT_PATHS: Record<SuitId, readonly string[]> = {
  S: [
    "M12 2.5C12 2.5 3.5 9 3.5 13.6C3.5 16 5.4 17.9 7.8 17.9C9.3 17.9 10.6 17.2 11.3 16.1C11.1 18.3 10.2 20 8.5 21.5H15.5C13.8 20 12.9 18.3 12.7 16.1C13.4 17.2 14.7 17.9 16.2 17.9C18.6 17.9 20.5 16 20.5 13.6C20.5 9 12 2.5 12 2.5Z",
  ],
  H: [
    "M12 21C12 21 3 14.5 3 8.8C3 6.1 5.1 4 7.7 4C9.5 4 11.1 5 12 6.6C12.9 5 14.5 4 16.3 4C18.9 4 21 6.1 21 8.8C21 14.5 12 21 12 21Z",
  ],
  D: ["M12 2.5Q15.5 7.5 19.5 12Q15.5 16.5 12 21.5Q8.5 16.5 4.5 12Q8.5 7.5 12 2.5Z"],
  C: [
    "M7.7 7.3a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0Z",
    "M3 13.4a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0Z",
    "M12.4 13.4a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0Z",
    "M12 8.5L8.2 14.2H15.8Z",
    "M11.2 14C11 17.5 10.2 19.8 8.5 21.5H15.5C13.8 19.8 13 17.5 12.8 14Z",
  ],
};

/**
 * The suit's shapes for use inside another SVG, in 24×24 units: place it with a
 * transform on a parent <g>. Fills with currentColor unless a fill is given.
 */
export function SuitPaths({ suit, fill }: { suit: string | null | undefined; fill?: string }) {
  if (!isSuitId(suit)) return null;
  return (
    <>
      {SUIT_PATHS[suit].map((d) => (
        <path key={d} d={d} fill={fill ?? "currentColor"} />
      ))}
    </>
  );
}

export interface SuitShapeProps {
  suit: string | null | undefined;
  /** Accessible name; defaults to decorative (hidden), since nearby text names the card. */
  label?: string;
  class?: string;
}

/** A suit sized like a letter (1em), coloured red or by the surrounding text. */
export function SuitShape({ suit, label, class: extraClass }: SuitShapeProps) {
  if (!isSuitId(suit)) return null;
  return (
    <svg
      class={`suit-shape suit-shape--${isRedSuit(suit) ? "red" : "black"}${extraClass ? ` ${extraClass}` : ""}`}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      focusable="false"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": "true" })}
    >
      <SuitPaths suit={suit} />
    </svg>
  );
}

export interface CardTextProps {
  rank: string | null | undefined;
  suit?: string | null;
  class?: string;
}

/** A card written out in a line of text: the rank, then its suit shape. */
export function CardText({ rank, suit, class: extraClass }: CardTextProps) {
  return (
    <span
      class={`card-text${extraClass ? ` ${extraClass}` : ""}`}
      role="img"
      aria-label={cardName(rank, suit)}
    >
      <span aria-hidden="true">{rank ?? ""}</span>
      <SuitShape suit={suit} />
    </span>
  );
}

export interface CardListProps {
  cards: ReadonlyArray<{ rank: string | null | undefined; suit?: string | null }>;
  /** Shown when there are no cards. */
  empty?: string;
  class?: string;
}

/** Cards in a row of text, e.g. a result's hands. */
export function CardList({ cards, empty = "", class: extraClass }: CardListProps) {
  if (cards.length === 0) return <span class={extraClass}>{empty}</span>;
  return (
    <span class={`card-list${extraClass ? ` ${extraClass}` : ""}`}>
      {cards.map((c, i) => (
        <CardText key={i} rank={c.rank} suit={c.suit ?? null} />
      ))}
    </span>
  );
}
