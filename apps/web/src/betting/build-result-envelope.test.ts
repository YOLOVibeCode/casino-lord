import "fake-indexeddb/auto";
import { createStubModule, houseSettings, STUB_RULES } from "@casino-lord/core/testing";
import { getCurrentSeriesResults } from "@casino-lord/core";
import { describe, expect, it } from "vitest";
import { asUntypedModule } from "../table/module-types.js";
import { createTableStore } from "../table/store.js";

describe("importing in Solo", () => {
  function solo(outcomeSource: "physical" | "virtual" = "physical") {
    let n = 0;
    return createTableStore({
      game: "baccarat",
      module: asUntypedModule(createStubModule()),
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => `id-${++n}`,
      participation: { ...houseSettings().participation, outcomeSource },
    });
  }

  it("numbers the results on from the current series and leaves the bets on the table", async () => {
    const store = solo();
    store.record(12, { quick: false });
    store.emit({ type: "BETS_OPENED", roundId: "r1" });
    store.emit({ type: "BETS_CLOSED", roundId: "r1", by: "dealer" });

    await store.importResults([3, 15, 8]);

    const results = getCurrentSeriesResults(store.getComposed().platform);
    expect(results.map((r) => [r.index, r.data])).toEqual([
      [0, 12],
      [1, 3],
      [2, 15],
      [3, 8],
    ]);
    const round = () => store.getComposed().platform.rounds.at(-1);
    expect(round()).toMatchObject({ id: "r1", status: "closed" });

    // The next result the dealer records is the one that settles them.
    store.record(9, { quick: false });
    expect(round()).toMatchObject({ id: "r1", status: "settled" });
  });

  it("refuses where the app deals", async () => {
    const store = solo("virtual");
    await expect(store.importResults([3])).rejects.toThrow("MIXED_SERIES");
    expect(store.events.some((e) => e.type === "RESULT_RECORDED")).toBe(false);
  });
});
