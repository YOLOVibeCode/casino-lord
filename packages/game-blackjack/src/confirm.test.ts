import { describe, expect, it } from "vitest";
import { blackjackConfirm } from "./confirm.js";
import { evaluateLiveInput } from "./round-state.js";
import { rebuildDerived, initialState } from "./state.js";
import { DEFAULT_BLACKJACK_RULES } from "./rules.js";
import type { PlacedBet } from "@casino-lord/core";
import type { BlackjackBetTarget } from "./bet-target.js";
import type { Card, Seat, SeatOutcome } from "./types.js";

function c(rank: Card["rank"], suit: Card["suit"] = "S"): Card {
  return { rank, suit };
}

describe("confirm", () => {
  it("blocks on illegal dealer sequence", () => {
    const rules = { ...DEFAULT_BLACKJACK_RULES, entryDepth: "full" as const };
    const live = {
      dealer: [c("10"), c("7"), c("2")],
      seats: {
        1: [
          {
            cards: [c("10"), c("9")],
            doubled: false,
            fromSplit: false,
            surrendered: false,
            outcome: null,
          },
        ],
      },
    };
    const base = { rounds: [], liveInput: live };
    const state = { ...base, ...rebuildDerived(base, rules) };
    const confirm = blackjackConfirm(state, rules);
    expect(confirm?.enabled).toBe(false);
    expect(confirm?.badges?.length).toBeGreaterThan(0);
  });

  it("allows override with dealerError", () => {
    const rules = { ...DEFAULT_BLACKJACK_RULES, entryDepth: "full" as const };
    const live = {
      dealer: [c("10"), c("7"), c("2")],
      seats: {
        1: [
          {
            cards: [c("10"), c("9")],
            doubled: false,
            fromSplit: false,
            surrendered: false,
            outcome: null,
          },
        ],
      },
      recordDespiteDealerError: true,
    };
    const eval_ = evaluateLiveInput(live, rules);
    const base = { rounds: [], liveInput: live };
    const state = {
      ...base,
      ...rebuildDerived(base, rules),
      roundEvaluation: eval_,
    };
    const confirm = blackjackConfirm(state, rules);
    expect(confirm?.enabled).toBe(true);
    expect(confirm?.result?.dealerError).toBe(true);
  });

  // Every bet is settled by its seat's result (SPEC-BLACKJACK §13.5), so none may be missing.
  describe("with bets on the table", () => {
    const rules = DEFAULT_BLACKJACK_RULES;
    const bet = (seat: Seat): PlacedBet<BlackjackBetTarget> => ({
      id: `b${seat}`,
      playerId: `p${seat}`,
      roundId: "r1",
      type: "main",
      target: { seat },
      amount: 100,
      declared: false,
      working: false,
      placedAt: "2026-01-01T00:00:00.000Z",
      originRoundId: "r1",
    });
    const stateWith = (outcomes: Partial<Record<Seat, SeatOutcome>>) => {
      const seats = Object.fromEntries(
        Object.entries(outcomes).map(([seat, outcome]) => [
          seat,
          [{ cards: [], doubled: false, fromSplit: false, surrendered: false, outcome }],
        ]),
      );
      const base = { rounds: [], liveInput: { dealer: [c("10"), c("7")], seats } };
      return { ...base, ...rebuildDerived(base, rules) };
    };

    it("names the seats still to enter, and does not confirm without them", () => {
      const confirm = blackjackConfirm(stateWith({ 2: "win" }), rules, [bet(5), bet(2), bet(3)]);
      expect(confirm).toMatchObject({ label: "ENTER SEAT 3, 5", enabled: false, result: null });
    });

    it("confirms once every seat with a bet has a result", () => {
      const confirm = blackjackConfirm(stateWith({ 2: "win", 3: "push" }), rules, [bet(2), bet(3)]);
      expect(confirm).toMatchObject({ label: "DEALER 17 · 1W 0L 1P", enabled: true });
    });

    it("asks for nothing more when nobody has bet", () => {
      expect(blackjackConfirm(stateWith({ 1: "win" }), rules, [])?.enabled).toBe(true);
    });
  });
});
