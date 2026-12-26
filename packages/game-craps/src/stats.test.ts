import type { TableEvent } from "@casino-lord/core";
import { describe, expect, it } from "vitest";
import { reduce } from "./reducer.js";
import { crapsStats } from "./stats.js";
import { initialState } from "./state.js";
import { DEFAULT_CRAPS_RULES } from "./rules.js";

describe("crapsStats", () => {
  it("returns shooter and table stat rows", () => {
    const rows = crapsStats(initialState(), DEFAULT_CRAPS_RULES);
    expect(rows.some((r) => r.label === "Shooter rolls")).toBe(true);
    expect(rows.some((r) => r.label === "Distribution")).toBe(true);
  });
});

describe("table totals (SPEC-CRAPS §6)", () => {
  let seq = 0;
  const event = (body: Record<string, unknown>) =>
    ({ seq: ++seq, at: "2026-01-01T00:00:00.000Z", ...body }) as TableEvent;
  const roll = (id: string, a: number, b: number) =>
    event({
      type: "RESULT_RECORDED",
      result: {
        id,
        index: 0,
        recordedAt: "2026-01-01T00:00:00.000Z",
        quick: false,
        source: "physical",
        by: "dealer",
        data: { a, b, total: a + b, hard: a === b && [4, 6, 8, 10].includes(a + b) },
      },
    });
  const play = (events: TableEvent[], start = initialState()) =>
    events.reduce((s, e) => reduce(s, e, DEFAULT_CRAPS_RULES), start);

  it("count each roll once, however many rolls the shooter has", () => {
    const state = play([roll("r1", 2, 4), roll("r2", 3, 5), roll("r3", 1, 6), roll("r4", 2, 2)]);
    expect(state.table.rolls).toBe(4);
    expect(state.table.sevensRolled).toBe(1);
    expect(state.table.distribution.reduce((a, b) => a + b, 0)).toBe(4);
    expect(state.table.distribution[7]).toBe(1);
    expect(state.table.distribution[4]).toBe(1);
  });

  it("stay right after an undo and an edit", () => {
    let state = play([roll("r1", 2, 4), roll("r2", 3, 5), roll("r3", 5, 6)]);
    state = reduce(state, event({ type: "RESULT_UNDONE", resultId: "r3" }), DEFAULT_CRAPS_RULES);
    expect(state.table.rolls).toBe(2);
    expect(state.table.distribution[11]).toBe(0);
    state = reduce(
      state,
      event({
        type: "RESULT_EDITED",
        result: {
          id: "r2",
          index: 1,
          recordedAt: "2026-01-01T00:00:00.000Z",
          quick: false,
          source: "physical",
          by: "dealer",
          data: { a: 4, b: 5, total: 9, hard: false },
        },
      }),
      DEFAULT_CRAPS_RULES,
    );
    expect(state.table.rolls).toBe(2);
    expect(state.table.distribution[8]).toBe(0);
    expect(state.table.distribution[9]).toBe(1);
  });

  it("start each shooter's hand fresh and count the longest hand once", () => {
    const newShooter = (id: string) =>
      event({ type: "SERIES_STARTED", seriesId: id, label: "Shooter", auto: true });
    // Shooter 1: point 5, then 3, then seven-out (3 rolls). Shooter 2: 11, 8.
    let state = play([roll("r1", 2, 3), roll("r2", 1, 2), roll("r3", 3, 4), newShooter("s2")]);
    expect(state.table.longestHand).toBe(3);
    state = play([roll("r4", 5, 6), roll("r5", 4, 4)], state);
    expect(state.shooter.rollCount).toBe(2);
    expect(state.shooter.rolls.map((r) => r.id)).toEqual(["r4", "r5"]);
    expect(state.phase).toBe("point");
    expect(state.point).toBe(8);
    expect(state.table.rolls).toBe(5);
    expect(state.table.longestHand).toBe(3);
    expect(state.table.shooters).toBe(2);

    // Removing a roll of shooter 1 keeps shooter 2's hand where it began.
    state = reduce(state, event({ type: "RESULT_DELETED", resultId: "r2" }), DEFAULT_CRAPS_RULES);
    expect(state.shooter.rolls.map((r) => r.id)).toEqual(["r4", "r5"]);
    expect(state.table.rolls).toBe(4);
    expect(state.table.longestHand).toBe(2);
  });

  it("count the first shooter at a table that began without a series start", () => {
    const newShooter = (id: string) => event({ type: "SERIES_STARTED", seriesId: id, auto: true });
    // Synced tables record no start for the first shooter.
    expect(play([]).table.shooters).toBe(0);
    expect(play([roll("r1", 2, 3), roll("r2", 1, 2)]).table.shooters).toBe(1);
    // Local tables start the first series before any roll: still one shooter, then two.
    let state = play([newShooter("s1"), roll("r1", 2, 3), roll("r2", 3, 4)]);
    expect(state.table.shooters).toBe(1);
    state = play([newShooter("s2"), roll("r3", 5, 6)], state);
    expect(state.table.shooters).toBe(2);
    expect(state.shooter.rollCount).toBe(1);
  });
});
