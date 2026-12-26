import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { TableEvent } from "@casino-lord/core";
import { baccaratModule, DEFAULT_BACCARAT_RULES } from "@casino-lord/game-baccarat";
import { buildTableMeta, currentSeriesCommit } from "./meta.js";
import { asUntypedModule } from "./module-types.js";
import { createTableStore } from "./store.js";

describe("currentSeriesCommit", () => {
  it("returns the latest series commitment prefix source", () => {
    const events: TableEvent[] = [
      {
        seq: 1,
        at: "2026-01-01T00:00:00.000Z",
        type: "SERIES_STARTED",
        seriesId: "s1",
        commit: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
      },
      {
        seq: 2,
        at: "2026-01-01T00:00:01.000Z",
        type: "SERIES_STARTED",
        seriesId: "s2",
        commit: "1111111122222222333333334444444445555555555555555555555555555555",
      },
    ];
    expect(currentSeriesCommit(events)).toBe(
      "1111111122222222333333334444444445555555555555555555555555555555",
    );
  });
});

describe("buildTableMeta", () => {
  it("moves to the next shoe at a synced table saved without a start for the first", () => {
    const module = asUntypedModule(baccaratModule);
    let n = 0;
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: DEFAULT_BACCARAT_RULES,
      rng: () => 0,
      id: () => `id-${++n}`,
    });
    const seriesNumber = (events: TableEvent[]): number => {
      const composed = store.getComposed();
      return buildTableMeta(composed, events, module, composed.module).seriesNumber;
    };
    // The log an older server saved for the same table: only the first SERIES_STARTED is missing.
    const synced = (): TableEvent[] => store.events.filter((_, i) => i !== 1);

    store.record({ outcome: "B" }, { quick: true });
    expect(synced().map((e) => e.type)).toEqual(["TABLE_CREATED", "RESULT_RECORDED"]);
    expect(seriesNumber(synced())).toBe(1);

    store.startNewSeries();
    expect(seriesNumber(synced())).toBe(2);
    expect(seriesNumber([...store.events])).toBe(2);

    store.startNewSeries();
    expect(seriesNumber(synced())).toBe(3);
  });
});
