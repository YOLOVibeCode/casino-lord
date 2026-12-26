import { describe, expect, it } from "vitest";
import {
  canUndoResult,
  getSettlementTicker,
  seatedPlayers,
  sortPlayers,
} from "./betting-selectors.js";
import { initialPlatformState } from "./platform-state.js";
import type { Player } from "./data-model.js";

describe("betting selectors", () => {
  it("formats settlement ticker", () => {
    const state = {
      ...initialPlatformState(),
      players: [
        {
          id: "p1",
          name: "Ana",
          color: "#f00",
          status: "active" as const,
          joinedAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "p2",
          name: "Ben",
          color: "#0f0",
          status: "active" as const,
          joinedAt: "2026-01-01T00:00:01.000Z",
        },
      ],
      bets: [
        {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:02.000Z",
          originRoundId: "r1",
        },
        {
          id: "b2",
          playerId: "p2",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:03.000Z",
          originRoundId: "r1",
        },
      ],
      settlements: {
        r1: [
          { betId: "b1", outcome: "win" as const, returned: 200, profit: 100 },
          { betId: "b2", outcome: "lose" as const, returned: 0, profit: -100 },
        ],
      },
    };

    expect(getSettlementTicker(state, "r1")).toBe("Ana +100 · Ben -100");
  });

  it("blocks undo when later round has bets", () => {
    const state = {
      ...initialPlatformState(),
      participation: {
        playerMode: "on" as const,
        bank: "house" as const,
        outcomeSource: "physical" as const,
      },
      rounds: [
        {
          id: "r1",
          status: "settled" as const,
          openedAt: "2026-01-01T00:00:01.000Z",
          resultId: "res1",
        },
        { id: "r2", status: "open" as const, openedAt: "2026-01-01T00:00:02.000Z" },
      ],
      bets: [
        {
          id: "b1",
          playerId: "p1",
          roundId: "r2",
          type: "high",
          amount: 50,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:03.000Z",
          originRoundId: "r2",
        },
      ],
    };

    const result = canUndoResult(state, "res1");
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("next round");
  });

  it("sorts players by bankroll descending", () => {
    const players: Player[] = [
      {
        id: "a",
        name: "A",
        color: "#f00",
        status: "active",
        joinedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "b",
        name: "B",
        color: "#0f0",
        status: "active",
        joinedAt: "2026-01-01T00:00:01.000Z",
      },
    ];
    const state = {
      ...initialPlatformState(),
      players,
      bankrolls: { a: 100, b: 500 },
    };
    const sorted = sortPlayers(players, state, "bankroll");
    expect(sorted.map((p) => p.id)).toEqual(["b", "a"]);
  });
});

describe("seatedPlayers", () => {
  const player = (
    id: string,
    seat: number | undefined,
    status: Player["status"],
    joinedAt: string,
  ): Player => ({
    id,
    name: id,
    color: "#E53935",
    ...(seat !== undefined ? { seat } : {}),
    status,
    joinedAt,
  });

  it("lists admitted players with a seat, in seat order", () => {
    const players = [
      player("cy", 5, "active", "2026-01-01T00:00:03.000Z"),
      player("ana", 2, "active", "2026-01-01T00:00:01.000Z"),
      player("ben", 3, "away", "2026-01-01T00:00:02.000Z"),
      player("dee", undefined, "active", "2026-01-01T00:00:04.000Z"),
      player("eve", 4, "pending", "2026-01-01T00:00:05.000Z"),
      player("fay", 6, "removed", "2026-01-01T00:00:06.000Z"),
    ];
    expect(seatedPlayers(players)).toEqual([
      { seat: 2, playerId: "ana" },
      { seat: 3, playerId: "ben" },
      { seat: 5, playerId: "cy" },
    ]);
  });

  it("gives a seat two players claim to the one who joined first", () => {
    const players = [
      player("late", 1, "active", "2026-01-01T00:00:09.000Z"),
      player("early", 1, "active", "2026-01-01T00:00:01.000Z"),
    ];
    expect(seatedPlayers(players)).toEqual([{ seat: 1, playerId: "early" }]);
  });
});
