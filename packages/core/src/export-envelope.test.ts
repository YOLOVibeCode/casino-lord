import { describe, expect, it } from "vitest";
import {
  base64UrlEncodeJson,
  buildExportEnvelope,
  buildExportHeader,
  buildSeriesFromEvents,
  countSeries,
  encodeBetTargetForExport,
  listSeriesStarts,
  parseExportEnvelope,
  prefixEventsThroughSeries,
  sliceEventsForSeries,
} from "./export-envelope.js";
import { replay } from "./replay.js";
import { getCurrentSeriesResults } from "./series-selectors.js";
import {
  createStubModule,
  ev,
  houseSettings,
  resultEnvelope,
  STUB_RULES,
} from "./testing/stub-module.js";

describe("export-envelope", () => {
  it("builds Appendix A header with commit, seed, and seriesId", () => {
    const header = buildExportHeader({
      game: "baccarat",
      code: "K7X2PQ",
      seriesNumber: 1,
      seriesStartedAt: "2026-01-01T00:00:02.000Z",
      source: "virtual",
      rules: STUB_RULES,
      commit: "a".repeat(64),
      seed: "010203040506070708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20",
      seriesId: "11111111-2222-4333-8444-555555555555",
    });
    expect(header).toContain("commit=" + "a".repeat(64));
    expect(header).toContain(
      "seed=010203040506070708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20",
    );
    expect(header).toContain("seriesId=11111111-2222-4333-8444-555555555555");
    expect(header).toContain(`rules=${base64UrlEncodeJson(STUB_RULES)}`);
  });

  it("builds full envelope with players and bets", () => {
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
        seriesId: "11111111-2222-4333-8444-555555555555",
        commit: "a".repeat(64),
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
        type: "SERIES_ENDED",
        seriesId: "11111111-2222-4333-8444-555555555555",
        seed: "010203040506070708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20",
      }),
    ];

    const composed = replay(events, module, STUB_RULES, { code: "K7X2PQ" });
    const series = buildSeriesFromEvents<{ value: number }>(events, 1, "baccarat")!;
    const body = module.exportSeries(series, STUB_RULES);
    const text = buildExportEnvelope({
      game: "baccarat",
      code: "K7X2PQ",
      seriesNumber: 1,
      seriesStartedAt: series.startedAt,
      source: "virtual",
      rules: STUB_RULES,
      series,
      gameBody: body,
      platform: composed.platform,
      events,
    });

    expect(text).toContain("#players");
    expect(text).toContain("p1 Ana issued=500");
    expect(text).toContain("#bets");
    expect(text).toContain("r1 p1 high 100 win 100");

    const parsed = parseExportEnvelope(text);
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.header.commit).toBe("a".repeat(64));
    expect(parsed.header.seriesId).toBe("11111111-2222-4333-8444-555555555555");
    expect(parsed.players).toHaveLength(1);
    expect(parsed.bets).toHaveLength(1);

    const imported = module.importSeries(parsed.body, STUB_RULES);
    expect("error" in imported).toBe(false);
    if ("error" in imported) return;
    expect(imported.results).toEqual([{ value: 15 }]);
  });

  it("encodes complex bet targets as base64url JSON", () => {
    const encoded = encodeBetTargetForExport("straight", { kind: "straight", pocket: 17 });
    expect(encoded.startsWith("straight:")).toBe(true);
    const parsed = parseExportEnvelope(
      [
        "#casino-lord v3 game=roulette table=TEST01 series=1 started=2026-01-01T00:00:00.000Z source=virtual rules=eyJ3aGVlbCI6ImRyYWdvbiJ9",
        "#players",
        "#bets",
        `r1 p1 ${encoded} 50 win 100`,
      ].join("\n"),
    );
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.bets[0]?.target).toEqual({ kind: "straight", pocket: 17 });
  });

  it("slices events for series boundaries", () => {
    const events = [
      ev(1, "2026-01-01T00:00:01.000Z", {
        type: "TABLE_CREATED",
        game: "baccarat",
        participation: houseSettings().participation,
        settings: houseSettings(),
      }),
      ev(2, "2026-01-01T00:00:02.000Z", { type: "SERIES_STARTED", seriesId: "s1" }),
      ev(3, "2026-01-01T00:00:03.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("r1", 0, 10),
      }),
      ev(4, "2026-01-01T00:00:04.000Z", { type: "SERIES_STARTED", seriesId: "s2" }),
      ev(5, "2026-01-01T00:00:05.000Z", {
        type: "RESULT_RECORDED",
        result: resultEnvelope("r2", 0, 20),
      }),
    ];
    expect(sliceEventsForSeries(events, 1)).toHaveLength(2);
    expect(sliceEventsForSeries(events, 2)).toHaveLength(2);
    expect(prefixEventsThroughSeries(events, 1)).toHaveLength(3);
  });

  it("exports the results as they stand after undos, edits and deletes", () => {
    const record = (seq: number, id: string, value: number) =>
      ev(seq, `2026-01-01T00:00:0${seq}.000Z`, {
        type: "RESULT_RECORDED",
        result: resultEnvelope(id, seq, value),
      });
    const events = [
      ev(1, "2026-01-01T00:00:01.000Z", { type: "SERIES_STARTED", seriesId: "s1" }),
      record(2, "r1", 10),
      record(3, "r2", 20),
      ev(4, "2026-01-01T00:00:04.000Z", { type: "RESULT_UNDONE", resultId: "r2" }),
      record(5, "r3", 30),
      record(6, "r4", 40),
      ev(7, "2026-01-01T00:00:07.000Z", {
        type: "RESULT_EDITED",
        result: resultEnvelope("r3", 5, 35),
      }),
      ev(8, "2026-01-01T00:00:08.000Z", { type: "RESULT_DELETED", resultId: "r4" }),
    ];
    const settings = houseSettings();
    const exported = buildSeriesFromEvents(events, 1, "baccarat")?.results;
    expect(exported?.map((r) => r.id)).toEqual(["r1", "r3"]);
    // The same list every screen shows.
    const composed = replay(
      [
        ev(0, "2026-01-01T00:00:00.000Z", {
          type: "TABLE_CREATED",
          game: "baccarat",
          participation: settings.participation,
          settings,
        }),
        ...events,
      ],
      createStubModule(),
      STUB_RULES,
      { code: "K7X2PQ" },
    );
    expect(exported?.map((r) => r.data)).toEqual(
      getCurrentSeriesResults(composed.platform).map((r) => r.data),
    );
  });

  describe("a table that recorded results before its first series start", () => {
    const created = ev(1, "2026-01-01T00:00:01.000Z", {
      type: "TABLE_CREATED",
      game: "baccarat",
      participation: houseSettings().participation,
      settings: houseSettings(),
    });
    const result = (seq: number, id: string) =>
      ev(seq, `2026-01-01T00:00:0${seq}.000Z`, {
        type: "RESULT_RECORDED",
        result: resultEnvelope(id, 0, 10),
      });
    const start = (seq: number, seriesId: string) =>
      ev(seq, `2026-01-01T00:00:0${seq}.000Z`, { type: "SERIES_STARTED", seriesId });

    const events = [created, result(2, "r1"), result(3, "r2"), start(4, "s2"), result(5, "r3")];

    it("counts those results as series 1", () => {
      expect(countSeries([created])).toBe(1);
      expect(countSeries(events.slice(0, 3))).toBe(1);
      expect(countSeries(events)).toBe(2);
      expect(countSeries([...events, start(6, "s3")])).toBe(3);
    });

    it("keeps every series reachable by its number", () => {
      const ids = (n: number) =>
        buildSeriesFromEvents(events, n, "baccarat")?.results.map((r) => r.id);
      expect(ids(1)).toEqual(["r1", "r2"]);
      expect(ids(2)).toEqual(["r3"]);
      expect(ids(3)).toBeUndefined();
      expect(buildSeriesFromEvents(events, 1, "baccarat")).toMatchObject({
        id: "series-1",
        number: 1,
        startedAt: created.at,
      });
      expect(buildSeriesFromEvents(events, 2, "baccarat")).toMatchObject({ id: "s2", number: 2 });
      expect(prefixEventsThroughSeries(events, 1)).toHaveLength(3);
      expect(prefixEventsThroughSeries(events, 2)).toHaveLength(5);
    });

    it("leaves tables that start their first series up front as they were", () => {
      const local = [created, start(2, "s1"), result(3, "r1"), start(4, "s2")];
      expect(countSeries(local)).toBe(2);
      expect(listSeriesStarts(local).map((s) => s.event?.seriesId)).toEqual(["s1", "s2"]);
      expect(countSeries([created, start(2, "s1"), start(3, "s2")])).toBe(2);
    });
  });
});
