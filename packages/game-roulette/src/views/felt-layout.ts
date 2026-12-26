/**
 * Where everything on the roulette player felt sits (SPEC-ROULETTE §13.2), as CSS grid
 * areas. Numbers sit on even tracks and the lines between them on odd tracks, so a split,
 * corner, street or six-line hit zone occupies exactly the line its numbers share. The tap
 * zones and the numbers are one grid, so they cannot drift apart at any size.
 *
 * Placements are given for the landscape table: zero on the left, three rows of twelve,
 * the 2:1 bets on the right, the street rail along the bottom, then the dozens and the
 * even-money bets.
 *   Rows:    1 line · 2 numbers 3,6…36 · 3 line · 4 numbers 2,5…35 · 5 line ·
 *            6 numbers 1,4…34 · 7 street rail · 8 dozens · 9 even-money bets
 *   Columns: 1 line · 2 zero · 3 line · street s (1–12) on 2s+2 with its line on 2s+3 ·
 *            28 the 2:1 bets · 29 line
 * The portrait table (zero on top, twelve rows of three, even-money and dozens down the
 * left) is the same placement transposed: portrait row = landscape column, portrait
 * column = 10 − landscape row. So the two orientations always agree.
 */
import type { RouletteBetTarget } from "../bet-target.js";
import { columnOf, rowOf } from "../felt.js";
import { isEuropeanLayout, type RouletteRules } from "../rules.js";
import type { Pocket } from "../types.js";

/**
 * How an item fills its area: a whole cell; a small target centred on a line or corner
 * (`line-start`: at the start of the area, clear of the zero line's targets); the upper or
 * lower half (0 and 00 share the zero column); or one of several equal slots across it.
 */
export type FeltShape = "cell" | "line" | "line-start" | "upper" | "lower" | "slot";

export interface FeltPlacement {
  /** First and last landscape row track, inclusive. */
  rows: [number, number];
  /** First and last landscape column track, inclusive. */
  cols: [number, number];
  shape: FeltShape;
  /** For `slot`: which of `of` equal slots, counted from the top of the landscape table. */
  slot?: { index: number; of: number };
}

export const RAIL_ROW = 7;
export const DOZEN_ROW = 8;
export const EVEN_MONEY_ROW = 9;
export const ZERO_COL = 2;
export const ZERO_LINE_COL = 3;
export const COLUMN_BET_COL = 28;
const ZERO_ROWS: [number, number] = [2, 6];

/** Column track of street s (1–12): the numbers 3s−2 … 3s. */
export function streetCol(street: number): number {
  return 2 * street + 2;
}

/** Row track of a number: 3, 6 … 36 on top, 1, 4 … 34 at the bottom. */
export function numberRow(n: number): number {
  return 2 * (4 - columnOf(n));
}

function at(row: number, col: number, shape: FeltShape): FeltPlacement {
  return { rows: [row, row], cols: [col, col], shape };
}

function slot(index: number): FeltPlacement {
  // 00-2, 0-00-2 and 0-2 share the zero line beside the 2.
  return {
    rows: [4, 4],
    cols: [ZERO_LINE_COL, ZERO_LINE_COL],
    shape: "slot",
    slot: { index, of: 3 },
  };
}

function isZero(p: Pocket): boolean {
  return p === 0 || p === "0" || p === "00";
}

function numbersOf(pockets: readonly Pocket[]): number[] {
  return pockets.filter((p): p is number => typeof p === "number" && p > 0);
}

function hasZero(pockets: readonly Pocket[]): boolean {
  return pockets.some(isZero);
}

/** The line track between two cell tracks, or the cell track itself when they are equal. */
function midway(tracks: number[]): number {
  return (Math.min(...tracks) + Math.max(...tracks)) / 2;
}

export function pocketPlacement(pocket: Pocket, rules: RouletteRules): FeltPlacement {
  if (typeof pocket !== "number" || pocket === 0) {
    const shape: FeltShape = isEuropeanLayout(rules) ? "cell" : pocket === "00" ? "upper" : "lower";
    return { rows: ZERO_ROWS, cols: [ZERO_COL, ZERO_COL], shape };
  }
  return at(numberRow(pocket), streetCol(rowOf(pocket)), "cell");
}

/** The hit zone of an inside bet; null for bets placed elsewhere (outside, call bets). */
export function insidePlacement(
  target: RouletteBetTarget,
  rules: RouletteRules,
): FeltPlacement | null {
  const american = !isEuropeanLayout(rules);
  switch (target.kind) {
    case "straight":
      return pocketPlacement(target.pocket, rules);
    case "split": {
      const numbers = numbersOf(target.pockets);
      if (numbers.length === 0) {
        // 0-00: the line between the two halves of the zero column.
        return { rows: ZERO_ROWS, cols: [ZERO_COL, ZERO_COL], shape: "line" };
      }
      if (hasZero(target.pockets)) {
        const n = numbers[0]!;
        if (american && n === 2) return slot(target.pockets.includes("00") ? 0 : 2);
        return at(numberRow(n), ZERO_LINE_COL, "line");
      }
      return at(
        midway(numbers.map(numberRow)),
        midway(numbers.map((n) => streetCol(rowOf(n)))),
        "line",
      );
    }
    case "street": {
      const numbers = numbersOf(target.pockets);
      if (!hasZero(target.pockets)) return at(RAIL_ROW, streetCol(rowOf(numbers[0]!)), "line");
      if (numbers.length === 1) return slot(1); // 0-00-2
      return at(midway(numbers.map(numberRow)), ZERO_LINE_COL, "line"); // 0-1-2, 0-2-3, 00-2-3
    }
    case "corner": {
      const numbers = numbersOf(target.pockets);
      if (!hasZero(target.pockets)) {
        return at(
          midway(numbers.map(numberRow)),
          midway(numbers.map((n) => streetCol(rowOf(n)))),
          "line",
        );
      }
      // European 0-1-2-3: the top end of the zero line (the basket takes the bottom end).
      if (!american) return at(1, ZERO_LINE_COL, "line");
      // American 0-00-2-3 and 0-00-1-2: in the zero column, level with the line they touch.
      return at(numbers.includes(3) ? 3 : 5, ZERO_COL, "line-start");
    }
    case "six_line": {
      const numbers = numbersOf(target.pockets);
      return at(RAIL_ROW, midway(numbers.map((n) => streetCol(rowOf(n)))), "line");
    }
    case "basket":
    case "top_line":
      return at(RAIL_ROW, ZERO_LINE_COL, "line");
    default:
      return null;
  }
}

/** The 2:1 bet for column n (1–3), at the end of that row of numbers. */
export function columnBetPlacement(n: 1 | 2 | 3): FeltPlacement {
  return at(2 * (4 - n), COLUMN_BET_COL, "cell");
}

export function dozenPlacement(n: 1 | 2 | 3): FeltPlacement {
  return {
    rows: [DOZEN_ROW, DOZEN_ROW],
    cols: [streetCol(4 * n - 3), streetCol(4 * n)],
    shape: "cell",
  };
}

/** Even-money bets in table order, each beside two streets. */
export const EVEN_MONEY_ORDER = ["low", "even", "red", "black", "odd", "high"] as const;

export function evenMoneyPlacement(kind: (typeof EVEN_MONEY_ORDER)[number]): FeltPlacement {
  const k = EVEN_MONEY_ORDER.indexOf(kind);
  return {
    rows: [EVEN_MONEY_ROW, EVEN_MONEY_ROW],
    cols: [streetCol(2 * k + 1), streetCol(2 * k + 2)],
    shape: "cell",
  };
}

/** CSS grid-area for the landscape table. */
export function landscapeArea(p: FeltPlacement): string {
  return `${p.rows[0]} / ${p.cols[0]} / ${p.rows[1] + 1} / ${p.cols[1] + 1}`;
}

/** CSS grid-area for the portrait table: the landscape placement transposed. */
export function portraitArea(p: FeltPlacement): string {
  return `${p.cols[0]} / ${10 - p.rows[1]} / ${p.cols[1] + 1} / ${11 - p.rows[0]}`;
}

/** Inline style that puts an item in its area in both orientations (see player-view.css). */
export function placementStyle(p: FeltPlacement): Record<string, string> {
  return {
    "--felt-h": landscapeArea(p),
    "--felt-v": portraitArea(p),
    ...(p.slot ? { "--felt-slot": String(p.slot.index), "--felt-slots": String(p.slot.of) } : {}),
  };
}

export function shapeClass(p: FeltPlacement): string {
  return `player-felt__at--${p.shape}`;
}
