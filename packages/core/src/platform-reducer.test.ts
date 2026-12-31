import { describe, expect, it } from "vitest";
import { replay } from "./replay.js";
import {
  createStubModule,
  ev,
  houseSettings,
  resultEnvelope,
  STUB_RULES,
} from "./testing/stub-module.js";
import { DEFAULT_TABLE_SETTINGS } from "./settings.js";
import {
  canUndoResult,
  getChipsInPlay,
  getClosedRound,
  getCurrentRound,
  getRoundBets,
} from "./betting-selectors.js";
import { getBankroll } from "./platform-state.js";

const module = createStubModule();

function baseEvents() {
  const settings = houseSettings();
  return [
    ev(1, "2026-01-01T00:00:01.000Z", {
      type: "TABLE_CREATED",
      game: "baccarat",
      participation: settings.participation,
      settings,
    }),
    ev(2, "2026-01-01T00:00:02.000Z", { type: "SERIES_STARTED", seriesId: "s1" }),
    ev(3, "2026-01-01T00:00:03.000Z", {
      type: "PLAYER_JOINED",
      player: {
        id: "p1",
        name: "Ana",
        color: "#f00",
        status: "active",
        joinedAt: "2026-01-01T00:00:03.000Z",
      },
    }),
    ev(4, "2026-01-01T00:00:04.000Z", {
      type: "BANK_ISSUED",
      playerId: "p1",
      amount: 500,
      reason: "buyin",
    }),
  ];
}

describe("platform round state machine", () => {
  it("runs open → close → settle cycle with bankroll update", () => {
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:06.000Z",
          originRoundId: "r1",
        },
      }),
      ev(7, "2026-01-01T00:00:07.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
      ev(8, "2026-01-01T00:00:08.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res1", 0, 15, "r1"),
      }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    expect(state.platform.rounds.find((r) => r.id === "r1")?.status).toBe("settled");
    expect(getBankroll(state.platform, "p1")).toBe(600);
    expect(state.platform.settlements.r1?.[0]?.outcome).toBe("win");
  });

  it("ignores RESULT_RECORDED without roundId", () => {
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res1", 0, 15),
      }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    expect(Object.keys(state.platform.settlements)).toHaveLength(0);
    expect(getBankroll(state.platform, "p1")).toBe(500);
    expect(state.platform.currentSeriesResults).toHaveLength(1);
    expect(state.platform.currentSeriesResults[0]?.id).toBe("res1");
  });

  it("no-ops late BET_PLACED after close", () => {
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
      ev(7, "2026-01-01T00:00:07.000Z", {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:07.000Z",
          originRoundId: "r1",
        },
      }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    expect(state.platform.bets).toHaveLength(0);
    expect(getBankroll(state.platform, "p1")).toBe(500);
  });

  it("records declared bets without bankroll change when bank is none", () => {
    const settings = {
      ...DEFAULT_TABLE_SETTINGS,
      participation: { playerMode: "on", bank: "none", outcomeSource: "physical" as const },
    };
    const events = [
      ev(1, "2026-01-01T00:00:01.000Z", {
        type: "TABLE_CREATED",
        game: "baccarat",
        participation: settings.participation,
        settings,
      }),
      ev(2, "2026-01-01T00:00:02.000Z", { type: "SERIES_STARTED", seriesId: "s1" }),
      ev(3, "2026-01-01T00:00:03.000Z", {
        type: "PLAYER_JOINED",
        player: {
          id: "p1",
          name: "Ana",
          color: "#f00",
          status: "active",
          joinedAt: "2026-01-01T00:00:03.000Z",
        },
      }),
      ev(4, "2026-01-01T00:00:04.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(5, "2026-01-01T00:00:05.000Z", {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: true,
          working: false,
          placedAt: "2026-01-01T00:00:05.000Z",
          originRoundId: "r1",
        },
      }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    expect(state.platform.bets).toHaveLength(1);
    expect(getBankroll(state.platform, "p1")).toBe(0);
  });

  it("carries working bets into the next round", () => {
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "working",
          amount: 50,
          declared: false,
          working: true,
          placedAt: "2026-01-01T00:00:06.000Z",
          originRoundId: "r1",
        },
      }),
      ev(7, "2026-01-01T00:00:07.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
      ev(8, "2026-01-01T00:00:08.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res1", 0, 10, "r1"),
      }),
      ev(9, "2026-01-01T00:00:09.000Z", { type: "BETS_OPENED", roundId: "r2" }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    const r2Bets = getRoundBets(state.platform, "r2");
    expect(r2Bets).toHaveLength(1);
    expect(r2Bets[0]?.type).toBe("working");
    expect(r2Bets[0]?.amount).toBe(50);
  });

  it("reverses settlement on RESULT_UNDONE", () => {
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:06.000Z",
          originRoundId: "r1",
        },
      }),
      ev(7, "2026-01-01T00:00:07.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
      ev(8, "2026-01-01T00:00:08.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res1", 0, 15, "r1"),
      }),
      ev(9, "2026-01-01T00:00:09.000Z", { type: "RESULT_UNDONE", resultId: "res1" }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    expect(getBankroll(state.platform, "p1")).toBe(400);
    expect(state.platform.rounds.find((r) => r.id === "r1")?.status).toBe("closed");
    expect(state.platform.settlements.r1).toBeUndefined();
  });

  // The next round opens by itself a few seconds after a result (SPEC.md §13.1), often before
  // the dealer has seen that the result was wrong.
  it("an undone round is the next to be settled, even after another has opened", () => {
    const bet = (id: string, roundId: string) => ({
      type: "BET_PLACED" as const,
      bet: {
        id,
        playerId: "p1",
        roundId,
        type: "high",
        amount: 100,
        declared: false,
        working: false,
        placedAt: "2026-01-01T00:00:06.000Z",
        originRoundId: roundId,
      },
    });
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", bet("b1", "r1")),
      ev(7, "2026-01-01T00:00:07.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
      ev(8, "2026-01-01T00:00:08.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("wrong", 0, 5, "r1"),
      }),
      ev(9, "2026-01-01T00:00:11.000Z", { type: "BETS_OPENED", roundId: "r2" }),
      ev(10, "2026-01-01T00:00:12.000Z", { type: "RESULT_UNDONE", resultId: "wrong" }),
    ];
    const undone = replay(events, module, STUB_RULES).platform;
    expect(getCurrentRound(undone)?.id).toBe("r1");
    expect(getClosedRound(undone)?.id).toBe("r1");

    events.push(
      ev(11, "2026-01-01T00:00:13.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("right", 0, 15, "r1"),
      }),
    );
    const fixed = replay(events, module, STUB_RULES).platform;
    expect(getBankroll(fixed, "p1")).toBe(600);
    expect(getCurrentRound(fixed)).toMatchObject({ id: "r2", status: "open" });
    expect(canUndoResult(fixed, "right").ok).toBe(true);

    events.push(ev(12, "2026-01-01T00:00:14.000Z", bet("b2", "r2")));
    const later = replay(events, module, STUB_RULES).platform;
    expect(canUndoResult(later, "right").ok).toBe(false);
  });

  it("opening the bets again before the result goes on with the same round", () => {
    const bet = (id: string) => ({
      type: "BET_PLACED" as const,
      bet: {
        id,
        playerId: "p1",
        roundId: "r1",
        type: "high",
        amount: 100,
        declared: false,
        working: false,
        placedAt: "2026-01-01T00:00:06.000Z",
        originRoundId: "r1",
      },
    });
    const closesAt = "2026-01-01T00:01:00.000Z";
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1", closesAt }),
      ev(6, "2026-01-01T00:00:06.000Z", bet("b1")),
      ev(7, "2026-01-01T00:00:07.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
      ev(8, "2026-01-01T00:00:08.000Z", bet("late")),
      ev(9, "2026-01-01T00:00:09.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(10, "2026-01-01T00:00:10.000Z", bet("b2")),
    ];
    const open = replay(events, module, STUB_RULES).platform;
    // Open as from the start: without the old countdown, or a time at which it closed.
    expect(open.rounds).toEqual([
      { id: "r1", status: "open", openedAt: "2026-01-01T00:00:05.000Z" },
    ]);
    expect(open.bets.map((b) => b.id)).toEqual(["b1", "b2"]);

    events.push(
      ev(11, "2026-01-01T00:00:11.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "auto" }),
      ev(12, "2026-01-01T00:00:12.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res1", 0, 15, "r1"),
      }),
      // Over is over: a round that has been paid can't be opened again.
      ev(13, "2026-01-01T00:00:13.000Z", { type: "BETS_OPENED", roundId: "r1" }),
    );
    const settled = replay(events, module, STUB_RULES).platform;
    expect(settled.rounds.map((r) => r.status)).toEqual(["settled"]);
    expect(getBankroll(settled, "p1")).toBe(700);
  });

  it("settles an edited result again when the edit does not name its round", () => {
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:06.000Z",
          originRoundId: "r1",
        },
      }),
      ev(7, "2026-01-01T00:00:07.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
      ev(8, "2026-01-01T00:00:08.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res1", 0, 5, "r1"),
      }),
      ev(9, "2026-01-01T00:00:09.000Z", {
        type: "RESULT_EDITED",
        result: resultEnvelope("res1", 0, 15),
      }),
    ];
    const state = replay(events, module, STUB_RULES).platform;
    expect(getBankroll(state, "p1")).toBe(600);
    expect(state.rounds[0]).toMatchObject({ status: "settled", resultId: "res1" });
  });

  it("lets a player take a bet back only while the betting is open", () => {
    const at = "2026-01-01T00:00:06.000Z";
    const stake = { type: "high", amount: 100, declared: false, working: false, placedAt: at };
    const bet = { id: "b1", playerId: "p1", roundId: "r1", originRoundId: "r1", ...stake };
    const closed = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, at, { type: "BET_PLACED", bet }),
      ev(7, "2026-01-01T00:00:07.000Z", { type: "BETS_CLOSED", roundId: "r1", by: "dealer" }),
    ];
    const remove = (by?: "dealer") => {
      const event = { type: "BET_REMOVED" as const, betId: "b1", ...(by ? { by } : {}) };
      const events = [...closed, ev(8, "2026-01-01T00:00:08.000Z", event)];
      return replay(events, module, STUB_RULES).platform;
    };
    expect(remove().bets).toHaveLength(1);
    expect(getBankroll(remove(), "p1")).toBe(400);
    expect(remove("dealer").bets).toHaveLength(0);
    expect(getBankroll(remove("dealer"), "p1")).toBe(500);
  });

  it("returns stake on BET_REMOVED with by: dealer same as without by", () => {
    const placed = {
      id: "b1",
      playerId: "p1",
      roundId: "r1",
      type: "high",
      amount: 100,
      declared: false,
      working: false,
      placedAt: "2026-01-01T00:00:06.000Z",
      originRoundId: "r1",
    };
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", { type: "BET_PLACED", bet: placed }),
      ev(7, "2026-01-01T00:00:07.000Z", {
        type: "BET_REMOVED",
        betId: "b1",
        by: "dealer",
      }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    expect(getBankroll(state.platform, "p1")).toBe(500);
    expect(state.platform.bets).toHaveLength(0);
  });

  it("reconciles chips in play", () => {
    const events = [
      ...baseEvents(),
      ev(5, "2026-01-01T00:00:05.000Z", { type: "BETS_OPENED", roundId: "r1" }),
      ev(6, "2026-01-01T00:00:06.000Z", {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "p1",
          roundId: "r1",
          type: "high",
          amount: 100,
          declared: false,
          working: false,
          placedAt: "2026-01-01T00:00:06.000Z",
          originRoundId: "r1",
        },
      }),
    ];

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    const chips = getChipsInPlay(state.platform);
    expect(chips.issued).toBe(500);
    expect(chips.inBankrolls + chips.onFelt).toBe(500);
  });
});
