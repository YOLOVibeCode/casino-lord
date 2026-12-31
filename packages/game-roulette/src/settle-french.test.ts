import {
  DEFAULT_TABLE_SETTINGS,
  getBankroll,
  getChipsOnFelt,
  replay,
  type TableEvent,
} from "@casino-lord/core";
import { describe, expect, it } from "vitest";
import { rouletteModule } from "./module.js";
import { FRENCH_ROULETTE_RULES } from "./rules.js";
import { settleOne, makeBet } from "./test-helpers.js";
import { settleRoulette } from "./settle.js";
import { initialState } from "./state.js";
import type { ImprisonedMarker, RouletteBetTarget } from "./bet-target.js";

describe("French zero rules", () => {
  it("la partage returns half on zero", () => {
    const rules = { ...FRENCH_ROULETTE_RULES, zeroRule: "la_partage" as const };
    const s = settleOne("red", 100, 0, rules, { kind: "red" });
    expect(s.outcome).toBe("partial");
    expect(s.returned).toBe(50);
    expect(s.profit).toBe(-50);
    expect(s.note).toContain("la partage");
  });

  it("en prison holds bet then pushes on win", () => {
    const rules = { ...FRENCH_ROULETTE_RULES, zeroRule: "en_prison" as const };
    const imprisoned = settleOne("red", 100, 0, rules, { kind: "red" });
    expect(imprisoned.outcome).toBe("stay");
    expect(imprisoned.carry?.working).toBe(true);

    const carry = imprisoned.carry!;
    const before = initialState(rules);
    const [nextSpin] = settleRoulette({
      bets: [carry],
      result: { pocket: 1 },
      before,
      after: before,
      rules,
    });
    expect(nextSpin!.outcome).toBe("push");
  });

  it("en prison loses on second zero when doublePrison is false", () => {
    const rules = { ...FRENCH_ROULETTE_RULES, zeroRule: "en_prison" as const, doublePrison: false };
    const carryTarget = { kind: "red" as const, imprisoned: true } as RouletteBetTarget &
      ImprisonedMarker;
    const bet = makeBet("red", 100, carryTarget);
    const before = initialState(rules);
    const [s] = settleRoulette({
      bets: [{ ...bet, working: true }],
      result: { pocket: 0 },
      before,
      after: before,
      rules,
    });
    expect(s!.outcome).toBe("lose");
  });

  it("an imprisoned bet that is released leaves the table with its stake", () => {
    const rules = { ...FRENCH_ROULETTE_RULES, zeroRule: "en_prison" as const };
    const participation = { playerMode: "on", bank: "house", outcomeSource: "physical" };
    const at = "2026-01-01T00:00:00.000Z";
    const player = { id: "p1", name: "Ana", color: "#f00", status: "active", joinedAt: at };
    const spin = (id: string, roundId: string, pocket: number) => {
      const envelope = { index: 0, recordedAt: at, quick: false, source: "physical", by: "dealer" };
      return { type: "RESULT_RECORDED", result: { id, ...envelope, roundId, data: { pocket } } };
    };
    const log = [
      {
        type: "TABLE_CREATED",
        game: "roulette",
        participation,
        settings: { ...DEFAULT_TABLE_SETTINGS, participation },
      },
      { type: "PLAYER_JOINED", player },
      { type: "BANK_ISSUED", playerId: "p1", amount: 500, reason: "buyin" },
      { type: "BETS_OPENED", roundId: "r1" },
      { type: "BET_PLACED", bet: makeBet("red", 100, { kind: "red" }) },
      spin("zero", "r1", 0),
      { type: "BETS_OPENED", roundId: "r2" },
      spin("red", "r2", 1),
      { type: "BETS_OPENED", roundId: "r3" },
    ].map((body, i) => ({ seq: i + 1, at, ...body }) as TableEvent);

    const table = (events: TableEvent[]) => replay(events, rouletteModule, rules).platform;
    expect(getBankroll(table(log.slice(0, 7)), "p1")).toBe(400);
    expect(getChipsOnFelt(table(log.slice(0, 7)))).toBe(100);
    expect(getBankroll(table(log), "p1")).toBe(500);
    expect(getChipsOnFelt(table(log))).toBe(0);
  });
});
