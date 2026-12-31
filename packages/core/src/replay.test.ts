import { describe, expect, it } from "vitest";
import { replay, stableStringify, assertReplayDeterministic, standingLog } from "./replay.js";
import {
  createStubModule,
  ev,
  houseSettings,
  resultEnvelope,
  STUB_RULES,
  type StubResult,
} from "./testing/stub-module.js";
import type { TableEvent } from "./events.js";
import { getClosedRound, getCurrentRound } from "./betting-selectors.js";
import { DEFAULT_TABLE_SETTINGS } from "./settings.js";
import { getLastResult } from "./series-selectors.js";
import { buildSeriesFromEvents, countSeries } from "./export-envelope.js";

describe("replay determinism", () => {
  it("replays a fixture log twice to byte-identical composed state", () => {
    const module = createStubModule();
    const settings = houseSettings();
    const events = [
      ev(1, "2026-01-01T00:00:01.000Z", {
        type: "TABLE_CREATED",
        game: "baccarat",
        participation: settings.participation,
        settings,
      }),
      ev(2, "2026-01-01T00:00:02.000Z", {
        type: "SERIES_STARTED",
        seriesId: "s1",
      }),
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
      ev(5, "2026-01-01T00:00:05.000Z", {
        type: "BETS_OPENED",
        roundId: "r1",
      }),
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
      ev(7, "2026-01-01T00:00:07.000Z", {
        type: "BETS_CLOSED",
        roundId: "r1",
        by: "dealer",
      }),
      ev(8, "2026-01-01T00:00:08.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res1", 0, 15, "r1"),
      }),
      ev(9, "2026-01-01T00:00:09.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res2", 1, 5),
      }),
    ];

    expect(() =>
      assertReplayDeterministic(events, module, STUB_RULES, { code: "K7X2PQ" }),
    ).not.toThrow();

    const first = stableStringify(replay(events, module, STUB_RULES, { code: "K7X2PQ" }));
    const second = stableStringify(replay(events, module, STUB_RULES, { code: "K7X2PQ" }));
    expect(first).toBe(second);

    const state = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    expect(state.module.results).toEqual([
      { id: "res1", value: 15 },
      { id: "res2", value: 5 },
    ]);
    expect(state.module.sum).toBe(20);
    expect(state.module.appliedThreshold).toBe(10);
    expect(state.platform.bankrolls.p1).toBe(600);
  });
});

describe("RESULT_EDITED recompute", () => {
  it("recomputes module series and bankroll after editing a settled result", () => {
    const module = createStubModule();
    const settings = houseSettings();
    const base = [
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

    const beforeEdit = replay(base, module, STUB_RULES);
    expect(beforeEdit.platform.bankrolls.p1).toBe(600);

    const edited = [
      ...base,
      ev(9, "2026-01-01T00:00:09.000Z", {
        type: "RESULT_EDITED",
        result: resultEnvelope("res1", 0, 5, "r1"),
      }),
    ];

    const afterEdit = replay(edited, module, STUB_RULES);
    expect(afterEdit.module.results).toEqual([{ id: "res1", value: 5 }]);
    expect(afterEdit.module.sum).toBe(5);
    expect(afterEdit.module.appliedThreshold).toBe(10);
    expect(afterEdit.platform.bankrolls.p1).toBe(400);
  });
});

describe("RESULT_DELETED recompute", () => {
  it("recomputes module series, removes the settlement and returns the bets", () => {
    const module = createStubModule();
    const settings = {
      ...DEFAULT_TABLE_SETTINGS,
      participation: { playerMode: "on", bank: "house", outcomeSource: "physical" as const },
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
      ev(4, "2026-01-01T00:00:04.000Z", {
        type: "BANK_ISSUED",
        playerId: "p1",
        amount: 500,
        reason: "buyin",
      }),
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
      ev(9, "2026-01-01T00:00:09.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("res2", 1, 20),
      }),
      ev(10, "2026-01-01T00:00:10.000Z", {
        type: "RESULT_DELETED",
        resultId: "res1",
      }),
    ];

    const state = replay(events, module, STUB_RULES);
    expect(state.module.results).toEqual([{ id: "res2", value: 20 }]);
    expect(state.module.sum).toBe(20);
    expect(state.module.appliedThreshold).toBe(10);
    expect(state.platform.settlements.r1).toBeUndefined();
    expect(state.platform.bankrolls.p1).toBe(500);
    expect(state.platform.bets).toHaveLength(0);
  });
});

describe("a corrected result", () => {
  const module = createStubModule();
  const at = (n: number) => `2026-01-01T00:00:${String(n).padStart(2, "0")}.000Z`;

  /** Numbers a log. Ana has 500 chips; `stake` puts 100 of them on a zone. */
  function log(
    bodies: (Parameters<typeof ev>[2] | [type: string, roundId: string])[],
    settings = houseSettings(),
  ) {
    const joined = { id: "p1", name: "Ana", color: "#f00", status: "active", joinedAt: at(0) };
    const start: Parameters<typeof ev>[2][] = [
      {
        type: "TABLE_CREATED",
        game: "baccarat",
        participation: settings.participation,
        settings,
      },
      { type: "SERIES_STARTED", seriesId: "s1" },
      { type: "PLAYER_JOINED", player: joined },
      { type: "BANK_ISSUED", playerId: "p1", amount: 500, reason: "buyin" },
    ];
    const declared = settings.participation.bank !== "house";
    return [...start, ...bodies].map((body, i) => {
      if (!Array.isArray(body)) return ev(i + 1, at(i + 1), body);
      const [type, roundId] = body;
      return ev(i + 1, at(i + 1), {
        type: "BET_PLACED",
        bet: {
          id: `${type}-${roundId}`,
          playerId: "p1",
          roundId,
          type,
          amount: 100,
          declared,
          working: false,
          placedAt: at(i + 1),
          originRoundId: roundId,
        },
      });
    });
  }
  const open = (roundId: string) => ({ type: "BETS_OPENED" as const, roundId });
  const close = (roundId: string) => ({ type: "BETS_CLOSED" as const, roundId, by: "dealer" });
  const result = (id: string, value: number, roundId: string) => ({
    type: "RESULT_RECORDED" as const,
    result: resultEnvelope(id, 0, value, roundId),
  });
  const remove = (resultId: string) => ({ type: "RESULT_DELETED" as const, resultId });
  const edit = (id: string, value: number) => ({
    type: "RESULT_EDITED" as const,
    result: resultEnvelope(id, 0, value),
  });
  const platform = (events: ReturnType<typeof log>) => replay(events, module, STUB_RULES).platform;

  it.each([
    ["won", 15],
    ["lost", 5],
  ])("returns a bet that %s when its result is deleted", (_, value) => {
    const table = platform(
      log([open("r1"), ["high", "r1"], close("r1"), result("x1", value, "r1"), remove("x1")]),
    );
    expect(table.bankrolls.p1).toBe(500);
    expect(table.bets).toHaveLength(0);
    // The round is over, so the next result can't settle it.
    expect(getCurrentRound(table)).toBeNull();
    expect(getClosedRound(table)).toBeNull();
  });

  it("leaves the round in play alone when an older result is deleted", () => {
    const table = platform(
      log([
        open("r1"),
        ["high", "r1"],
        close("r1"),
        result("x1", 5, "r1"),
        open("r2"),
        ["high", "r2"],
        remove("x1"),
      ]),
    );
    expect(table.bankrolls.p1).toBe(400);
    expect(table.bets.map((b) => b.id)).toEqual(["high-r2"]);
    expect(getCurrentRound(table)).toMatchObject({ id: "r2", status: "open" });
  });

  it("takes the bets off a table without a house bank, where no chips changed hands", () => {
    const settings = houseSettings();
    settings.participation = { ...settings.participation, bank: "none" };
    const table = platform(
      log(
        [open("r1"), ["high", "r1"], close("r1"), result("x1", 15, "r1"), remove("x1")],
        settings,
      ),
    );
    expect(table.bets).toHaveLength(0);
    expect(table.settlements).toEqual({});
    expect(table.bankrolls.p1).toBe(500);
  });

  it("keeps a bet that rides from hand to hand when the hand is deleted", () => {
    const deleted = [
      open("r1"),
      ["working", "r1"] as [string, string],
      close("r1"),
      result("x1", 5, "r1"),
      open("r2"),
      close("r2"),
      remove("x1"),
    ];
    expect(platform(log(deleted))).toMatchObject({
      bankrolls: { p1: 400 },
      bets: [{ id: "working-r1", roundId: "r2", originRoundId: "r1" }],
    });
  });

  it("an edit reads the same as having recorded the right result", () => {
    const night = (first: number, corrections: Parameters<typeof log>[0]) =>
      platform(
        log([
          open("r1"),
          ["high", "r1"],
          ["working", "r1"],
          close("r1"),
          result("x1", first, "r1"),
          open("r2"),
          ["low", "r2"],
          close("r2"),
          result("x2", 10, "r2"),
          ...corrections,
        ]),
      );
    const right = night(10, []);
    const edited = night(5, [edit("x1", 20), edit("x1", 10)]);
    expect(edited.bankrolls).toEqual(right.bankrolls);
    expect(edited.settlements).toEqual(right.settlements);
    expect(edited.bets).toEqual(right.bets);
    expect(right.bankrolls.p1).toBe(500 - 300 + 200);
  });

  it("moves a bet that rides on into a round that opened before its result was put right", () => {
    const table = platform(
      log([
        open("r1"),
        ["working", "r1"],
        close("r1"),
        result("wrong", 5, "r1"),
        open("r2"),
        { type: "RESULT_UNDONE", resultId: "wrong" },
        result("right", 10, "r1"),
      ]),
    );
    expect(table.bets).toMatchObject([{ id: "working-r1", roundId: "r2", originRoundId: "r1" }]);
    expect(getCurrentRound(table)).toMatchObject({ id: "r2", status: "open" });
    expect(table.bankrolls.p1).toBe(400);
  });

  it("keeps the rounds in order, however many were undone", () => {
    const undo = (resultId: string) => ({ type: "RESULT_UNDONE" as const, resultId });
    const undone = log([
      open("r1"),
      close("r1"),
      result("a", 5, "r1"),
      open("r2"),
      close("r2"),
      result("b", 5, "r2"),
      open("r3"),
      undo("b"),
      undo("a"),
    ]);
    const next = (events: ReturnType<typeof log>, id: string) => {
      const round = getCurrentRound(platform(events))!;
      return [...events, ev(events.length + 1, at(events.length + 1), result(id, 5, round.id))];
    };
    const order = (events: ReturnType<typeof log>) => {
      const { rounds } = platform(events);
      return {
        settled: rounds.filter((r) => r.resultId).map((r) => r.id),
        last: rounds.at(-1)?.id,
      };
    };
    const one = next(undone, "a2");
    expect(order(one)).toEqual({ settled: ["r1"], last: "r2" });
    const two = next(one, "b2");
    expect(order(two)).toEqual({ settled: ["r1", "r2"], last: "r3" });
    expect(order(next(two, "c"))).toEqual({ settled: ["r1", "r2", "r3"], last: "r3" });
  });
});

// SPEC.md §8.6: a result can start the next series. The two are one action (SPEC-CRAPS §5.3).
describe("a series that a result ended", () => {
  /** A game in which a 7 ends the series. */
  const module = {
    ...createStubModule(),
    endsSeries: (_: unknown, r: StubResult) => r.value === 7,
  };
  const at = (n: number) => `2026-01-01T00:00:${String(n).padStart(2, "0")}.000Z`;
  const settings = houseSettings();
  const log = (...bodies: Parameters<typeof ev>[2][]) =>
    [
      {
        type: "TABLE_CREATED" as const,
        game: "baccarat",
        participation: settings.participation,
        settings,
      },
      { type: "SERIES_STARTED" as const, seriesId: "s1" },
      ...bodies,
    ].map((body, i) => ev(i + 1, at(i + 1), body));
  const result = (id: string, value: number) => ({
    type: "RESULT_RECORDED" as const,
    result: resultEnvelope(id, 0, value),
  });
  const edit = (id: string, value: number) => ({
    type: "RESULT_EDITED" as const,
    result: resultEnvelope(id, 0, value),
  });
  const next = { type: "SERIES_STARTED" as const, seriesId: "s2", auto: true };

  /** The table's series, and the same as an export would number them. */
  function series(events: TableEvent[]) {
    const { platform } = replay(events, module, STUB_RULES);
    const standing = standingLog(events, module, STUB_RULES);
    expect(standingLog(standing, module, STUB_RULES)).toEqual(standing);
    expect(countSeries(standing)).toBe(platform.seriesNumber);
    const list = [
      ...platform.endedSeries,
      { number: platform.seriesNumber, results: platform.currentSeriesResults },
    ].map((s) => ({
      number: s.number,
      values: s.results.map((r) => (r.data as StubResult).value),
    }));
    for (const { number, values } of list) {
      const exported = buildSeriesFromEvents<StubResult>(standing, number, "baccarat")!;
      expect(exported.results.map((r) => r.data.value)).toEqual(values);
    }
    return list;
  }

  it("keeps its results in reach, and the one that ended it is still the last", () => {
    const events = log(result("a", 5), result("b", 7), next);
    expect(series(events)).toEqual([
      { number: 1, values: [5, 7] },
      { number: 2, values: [] },
    ]);
    expect(getLastResult(replay(events, module, STUB_RULES).platform)?.id).toBe("b");
  });

  it.each([
    ["undone", { type: "RESULT_UNDONE", resultId: "b" } as const, [5]],
    ["deleted", { type: "RESULT_DELETED", resultId: "b" } as const, [5]],
    ["edited", edit("b", 6), [5, 6]],
  ])("goes on when that result is %s", (_, correction, values) => {
    expect(series(log(result("a", 5), result("b", 7), next, correction))).toEqual([
      { number: 1, values },
    ]);
  });

  it("ends where a result is corrected to one that ends it", () => {
    const events = log(result("a", 5), result("b", 6), result("c", 8), edit("b", 7));
    expect(series(events)).toEqual([
      { number: 1, values: [5, 7] },
      { number: 2, values: [8] },
    ]);
  });

  it("is not started twice when the dealer had already started the next one", () => {
    const byHand = { type: "SERIES_STARTED" as const, seriesId: "s2" };
    const events = log(result("a", 6), byHand, result("b", 8), edit("a", 7));
    expect(series(events)).toEqual([{ number: 2, values: [8] }]);
  });

  it("is closed for good by a series the dealer starts", () => {
    const byHand = { type: "SERIES_STARTED" as const, seriesId: "s3" };
    const events = log(result("a", 7), next, byHand);
    expect(series(events)).toEqual([{ number: 3, values: [] }]);
    expect(getLastResult(replay(events, module, STUB_RULES).platform)).toBeNull();
  });

  // SPEC.md §14.3: every virtual series has its own committed shuffle, which has been used.
  it("is closed for good at a virtual table", () => {
    const events = log(result("a", 7), { ...next, commit: "c0" });
    expect(series(events)).toEqual([{ number: 2, values: [] }]);
  });
});

describe("SETTINGS_CHANGED rules-in-force", () => {
  it("replays byte-identically with mid-series threshold change", () => {
    const module = createStubModule();
    const settings = {
      ...DEFAULT_TABLE_SETTINGS,
      rules: STUB_RULES,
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
        type: "RESULT_RECORDED",
        result: resultEnvelope("r0", 0, 5),
      }),
      ev(4, "2026-01-01T00:00:04.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("r1", 1, 8),
      }),
      ev(5, "2026-01-01T00:00:05.000Z", {
        type: "SETTINGS_CHANGED",
        patch: { rules: { threshold: 20 } },
      }),
      ev(6, "2026-01-01T00:00:06.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("r2", 2, 12),
      }),
    ];

    expect(() => assertReplayDeterministic(events, module, STUB_RULES)).not.toThrow();

    const state = replay(events, module, STUB_RULES);
    expect(state.module.appliedThreshold).toBe(20);
    expect(state.module.results).toHaveLength(3);
  });
});

describe("SETTINGS_CHANGED animations", () => {
  it("replays byte-identically with animation preset patch", () => {
    const module = createStubModule();
    const settings = {
      ...DEFAULT_TABLE_SETTINGS,
      rules: STUB_RULES,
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
        type: "SETTINGS_CHANGED",
        patch: {
          animations: {
            "game.player_win": {
              enabled: true,
              style: "banner",
              durationMs: 900,
              intensity: 2,
              text: "PLAYER WINS",
              sound: null,
              soundVolume: 0.5,
              blockBoardUpdate: false,
            },
          },
        },
      }),
      ev(4, "2026-01-01T00:00:04.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("r0", 0, 5),
      }),
    ];

    expect(() => assertReplayDeterministic(events, module, STUB_RULES)).not.toThrow();

    const state = replay(events, module, STUB_RULES);
    expect(state.platform.settings.animations?.["game.player_win"]?.style).toBe("banner");
  });
});
