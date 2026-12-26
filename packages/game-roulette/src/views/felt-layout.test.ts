import { describe, expect, it } from "vitest";
import type { RouletteBetTarget } from "../bet-target.js";
import { columnOf, rowOf } from "../felt.js";
import { DEFAULT_ROULETTE_RULES } from "../rules.js";
import { allInsideTargets } from "../targets.js";
import {
  COLUMN_BET_COL,
  EVEN_MONEY_ORDER,
  RAIL_ROW,
  ZERO_LINE_COL,
  columnBetPlacement,
  dozenPlacement,
  evenMoneyPlacement,
  insidePlacement,
  landscapeArea,
  numberRow,
  pocketPlacement,
  portraitArea,
  streetCol,
} from "./felt-layout.js";

const EU = DEFAULT_ROULETTE_RULES;
const US = { ...DEFAULT_ROULETTE_RULES, wheel: "american" as const };
const isLine = (track: number) => track % 2 === 1;
const cellOf = (n: number) => ({ row: numberRow(n), col: streetCol(rowOf(n)) });

function place(target: RouletteBetTarget, rules = EU) {
  const p = insidePlacement(target, rules);
  if (!p) throw new Error(`no placement for ${JSON.stringify(target)}`);
  return p;
}

describe("roulette felt layout", () => {
  it("lays the numbers out as the classic table", () => {
    expect(cellOf(1)).toEqual({ row: 6, col: 4 });
    expect(cellOf(3)).toEqual({ row: 2, col: 4 });
    expect(cellOf(36)).toEqual({ row: 2, col: 26 });
    expect(columnBetPlacement(1).rows).toEqual([6, 6]);
    expect(columnBetPlacement(3).cols).toEqual([COLUMN_BET_COL, COLUMN_BET_COL]);
    // Portrait: zero on top across the three number columns, 1 2 3 on the first row.
    expect(portraitArea(pocketPlacement(0, EU))).toBe("2 / 4 / 3 / 9");
    expect(portraitArea(pocketPlacement(1, EU))).toBe("4 / 4 / 5 / 5");
    expect(portraitArea(pocketPlacement(3, EU))).toBe("4 / 8 / 5 / 9");
    expect(portraitArea(pocketPlacement(34, EU))).toBe("26 / 4 / 27 / 5");
  });

  it.each([
    ["European", EU],
    ["American", US],
  ])("gives every %s inside bet its own place", (_name, rules) => {
    const seen = new Map<string, string>();
    for (const target of allInsideTargets(rules)) {
      const p = place(target, rules);
      const key = `${landscapeArea(p)} ${p.shape} ${p.slot?.index ?? ""}`;
      expect(seen.get(key), `${JSON.stringify(target)} collides`).toBeUndefined();
      seen.set(key, JSON.stringify(target));
    }
  });

  it("puts each split on the line its two numbers share", () => {
    for (const target of allInsideTargets(EU)) {
      if (target.kind !== "split" || target.pockets.some((p) => p === 0)) continue;
      const [a, b] = target.pockets.map((p) => cellOf(p as number));
      const p = place(target);
      expect(p.rows[0]).toBe((a!.row + b!.row) / 2);
      expect(p.cols[0]).toBe((a!.col + b!.col) / 2);
      expect(isLine(p.rows[0]) !== isLine(p.cols[0]), JSON.stringify(target)).toBe(true);
      expect(p.shape).toBe("line");
    }
  });

  it("puts each corner where its four numbers meet", () => {
    for (const target of allInsideTargets(EU)) {
      if (target.kind !== "corner" || target.pockets.some((p) => p === 0)) continue;
      const cells = target.pockets.map((p) => cellOf(p as number));
      const p = place(target);
      expect(isLine(p.rows[0]) && isLine(p.cols[0])).toBe(true);
      for (const c of cells) {
        expect(Math.abs(c.row - p.rows[0])).toBe(1);
        expect(Math.abs(c.col - p.cols[0])).toBe(1);
      }
    }
  });

  it("puts streets and six lines on the rail beside their numbers", () => {
    expect(place({ kind: "street", pockets: [16, 17, 18] })).toMatchObject({
      rows: [RAIL_ROW, RAIL_ROW],
      cols: [streetCol(6), streetCol(6)],
    });
    expect(place({ kind: "six_line", pockets: [16, 17, 18, 19, 20, 21] }).cols[0]).toBe(
      streetCol(6) + 1,
    );
  });

  it("puts the zero bets on the zero line, level with their numbers", () => {
    expect(place({ kind: "split", pockets: [0, 1] })).toMatchObject({
      rows: [6, 6],
      cols: [ZERO_LINE_COL, ZERO_LINE_COL],
    });
    expect(place({ kind: "split", pockets: [0, 3] }).rows).toEqual([2, 2]);
    expect(place({ kind: "street", pockets: [0, 1, 2] }).rows).toEqual([5, 5]);
    expect(place({ kind: "street", pockets: [0, 2, 3] }).rows).toEqual([3, 3]);
    expect(place({ kind: "basket" })).toMatchObject({ rows: [RAIL_ROW, RAIL_ROW], cols: [3, 3] });
  });

  it("shares the American zero line beside the 2 between three bets, top to bottom", () => {
    expect(place({ kind: "split", pockets: [2, "00"] }, US).slot).toEqual({ index: 0, of: 3 });
    expect(place({ kind: "street", pockets: [0, "00", 2] }, US).slot).toEqual({ index: 1, of: 3 });
    expect(place({ kind: "split", pockets: [0, 2] }, US).slot).toEqual({ index: 2, of: 3 });
    expect(pocketPlacement("00", US).shape).toBe("upper");
    expect(pocketPlacement(0, US).shape).toBe("lower");
  });

  it("transposes a placement for portrait", () => {
    // Split 17-20: the line between streets 6 and 7, in the middle column of numbers.
    const split = place({ kind: "split", pockets: [17, 20] });
    expect(landscapeArea(split)).toBe("4 / 15 / 5 / 16");
    expect(portraitArea(split)).toBe("15 / 6 / 16 / 7");
    expect(columnOf(17)).toBe(2);
  });

  it("puts the dozens and even-money bets beside their streets", () => {
    expect(dozenPlacement(2).cols).toEqual([streetCol(5), streetCol(8)]);
    expect(EVEN_MONEY_ORDER.map((k) => evenMoneyPlacement(k).cols[0])).toEqual(
      [1, 3, 5, 7, 9, 11].map(streetCol),
    );
    // Portrait: even-money bets down the outside edge, dozens beside them.
    expect(portraitArea(evenMoneyPlacement("red"))).toBe("12 / 1 / 15 / 2");
    expect(portraitArea(dozenPlacement(1))).toBe("4 / 2 / 11 / 3");
  });
});
