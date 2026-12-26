import type { PlacedBet } from "@casino-lord/core";
import { describe, expect, it } from "vitest";
import type { BlackjackBetTarget } from "./bet-target.js";
import { blackjackModule } from "./module.js";
import { initialState } from "./state.js";

function bet(type: string, seat: 1 | 2 | 3, amount: number): PlacedBet<BlackjackBetTarget> {
  return {
    id: `${type}-${seat}`,
    playerId: `p${seat}`,
    roundId: "r1",
    type,
    target: { seat, betId: type as BlackjackBetTarget["betId"] },
    amount,
    declared: false,
    working: false,
    placedAt: "2026-01-01T00:00:00.000Z",
    originRoundId: "r1",
  };
}

describe("blackjack bets summary", () => {
  it("names each group only: the dealer's bar and the TV add the amount and count", () => {
    const rows = blackjackModule.bets.summary(
      [
        bet("main", 1, 100),
        bet("main", 2, 100),
        bet("double", 2, 100),
        bet("perfect_pairs", 3, 25),
      ],
      initialState(),
    );
    expect(rows).toEqual([
      { label: "MAIN", amount: 300, count: 3 },
      { label: "SIDE", amount: 25, count: 1 },
    ]);
  });
});
