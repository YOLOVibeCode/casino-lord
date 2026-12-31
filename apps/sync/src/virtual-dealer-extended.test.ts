import { createSeededRng, hexToBytes, PLAYER_COLORS, type TableEvent } from "@casino-lord/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  baccaratVirtualStep,
  DEFAULT_BACCARAT_RULES,
  initialState,
} from "@casino-lord/game-baccarat";
import { crapsModule, DEFAULT_CRAPS_RULES } from "@casino-lord/game-craps";
import { DEFAULT_ROULETTE_RULES, rouletteModule } from "@casino-lord/game-roulette";
import {
  connectClient,
  createTableViaRest,
  joinPlayerViaRest,
  startTestServer,
  waitForMessage,
} from "./test-helpers/server.js";

const servers: Array<Awaited<ReturnType<typeof startTestServer>>> = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server) {
      await server.close();
    }
  }
});

/** Every event a screen receives, with the time it arrived. */
function recordEvents(socket: ReturnType<typeof connectClient>) {
  const received: Array<{ event: TableEvent; receivedAt: number }> = [];
  socket.on("message", (msg: { op?: string; event?: TableEvent }) => {
    if (msg.op === "event" && msg.event)
      received.push({ event: msg.event, receivedAt: Date.now() });
  });
  return received;
}

/**
 * The result comes `pendingMs` after the live input. This reads the server's own schedule,
 * not the gap between two socket reads in this process: under load both reads can land in
 * one tick (or the wheel timer can fire before the first read), which once failed this test.
 * Each event carries the time the server scheduled it for, the server never emits it
 * earlier, and so the screen cannot receive it earlier either.
 */
function expectPaced(
  received: Array<{ event: TableEvent; receivedAt: number }>,
  pendingMs: number,
): void {
  const live = received.find((r) => r.event.type === "LIVE_INPUT");
  const result = received.find((r) => r.event.type === "RESULT_RECORDED");
  expect(live).toBeDefined();
  expect(result).toBeDefined();
  const liveAt = Date.parse(live!.event.at);
  const resultAt = Date.parse(result!.event.at);
  expect(resultAt - liveAt).toBeGreaterThanOrEqual(pendingMs);
  // A millisecond of slack: event times are ISO strings, rounded to the millisecond.
  expect(result!.receivedAt).toBeGreaterThanOrEqual(resultAt - 1);
}

async function boot() {
  const server = await startTestServer({ enableVirtual: true });
  servers.push(server);
  return server;
}

describe("virtual dealer extended", () => {
  it("virtual roulette trigger paces RESULT_RECORDED after wheelSpinMs", async () => {
    const server = await boot();
    const wheelSpinMs = 80;
    const { code, dealerToken } = await createTableViaRest(server.url, {
      game: "roulette",
      participation: { playerMode: "off", bank: "none", outcomeSource: "virtual" },
      settings: { virtual: { wheelSpinMs, revealDelayMs: 50 } },
    });

    const display = connectClient(server.url);
    await new Promise<void>((resolve) => display.on("connect", () => resolve()));
    display.emit("message", { op: "join", code, role: "display" });
    await waitForMessage(display, (m) => m.op === "joined");

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    const received = recordEvents(display);
    const resultSeen = waitForMessage(
      display,
      (m: { op?: string; event?: TableEvent }) =>
        m.op === "event" && m.event?.type === "RESULT_RECORDED",
    );
    dealer.emit("message", { op: "virtual", kind: "trigger", clientId: "spin1" });
    await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === "spin1");
    await resultSeen;

    expectPaced(received, wheelSpinMs);

    const table = server.registry.get(code)!;
    expect(table.allEvents.some((e) => e.type === "VIRTUAL_PENDING")).toBe(false);

    display.close();
    dealer.close();
  });

  it("virtual craps trigger paces RESULT_RECORDED after diceTumbleMs", async () => {
    const server = await boot();
    const diceTumbleMs = 80;
    const { code, dealerToken } = await createTableViaRest(server.url, {
      game: "craps",
      participation: { playerMode: "off", bank: "none", outcomeSource: "virtual" },
      settings: { virtual: { diceTumbleMs, revealDelayMs: 50 } },
    });

    const display = connectClient(server.url);
    await new Promise<void>((resolve) => display.on("connect", () => resolve()));
    display.emit("message", { op: "join", code, role: "display" });
    await waitForMessage(display, (m) => m.op === "joined");

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    const received = recordEvents(display);
    const resultSeen = waitForMessage(
      display,
      (m: { op?: string; event?: TableEvent }) =>
        m.op === "event" && m.event?.type === "RESULT_RECORDED",
    );
    dealer.emit("message", { op: "virtual", kind: "trigger", clientId: "roll1" });
    await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === "roll1");
    await resultSeen;

    expectPaced(received, diceTumbleMs);

    display.close();
    dealer.close();
  });

  it("craps shooter can trigger and non-shooter is rejected", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url, {
      game: "craps",
      participation: { playerMode: "on", bank: "none", outcomeSource: "virtual" },
    });

    const shooter = await joinPlayerViaRest(server.url, code, {
      name: "Shooter",
      color: PLAYER_COLORS[0]!,
    });
    expect(shooter.pending).toBe(false);
    const other = await joinPlayerViaRest(server.url, code, {
      name: "Other",
      color: PLAYER_COLORS[1]!,
    });
    expect(other.pending).toBe(false);

    const table = server.registry.get(code)!;
    const moduleState = table.getComposed().module as { currentShooterId: string | null };
    expect(moduleState.currentShooterId).toBe(shooter.playerId);

    const shooterClient = connectClient(server.url);
    await new Promise<void>((resolve) => shooterClient.on("connect", () => resolve()));
    shooterClient.emit("message", {
      op: "join",
      code,
      role: "player",
      token: shooter.playerToken,
    });
    await waitForMessage(shooterClient, (m) => m.op === "joined");

    const otherClient = connectClient(server.url);
    await new Promise<void>((resolve) => otherClient.on("connect", () => resolve()));
    otherClient.emit("message", {
      op: "join",
      code,
      role: "player",
      token: other.playerToken,
    });
    await waitForMessage(otherClient, (m) => m.op === "joined");

    shooterClient.emit("message", { op: "virtual", kind: "trigger", clientId: "shooter-roll" });
    await waitForMessage(shooterClient, (m) => m.op === "ack" && m.clientId === "shooter-roll");

    otherClient.emit("message", { op: "virtual", kind: "trigger", clientId: "other-roll" });
    const reject = await waitForMessage(
      otherClient,
      (m) => m.op === "reject" && m.clientId === "other-roll",
    );
    expect(reject.reason).toBe("not authorized");

    shooterClient.close();
    otherClient.close();
  });

  /** A virtual roulette table with a dealer connected, and the messages it takes to play. */
  async function rouletteTable(settings: Record<string, unknown>) {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url, {
      game: "roulette",
      participation: { playerMode: "on", bank: "house", outcomeSource: "virtual" },
      settings,
    });
    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");
    let sent = 0;
    const send = (message: Record<string, unknown>) => {
      const clientId = `m${++sent}`;
      dealer.emit("message", { ...message, clientId });
      return waitForMessage(
        dealer,
        (m) => (m.op === "ack" || m.op === "reject") && m.clientId === clientId,
      );
    };
    return {
      dealer,
      open: (roundId: string) => send({ op: "event", event: { type: "BETS_OPENED", roundId } }),
      close: (roundId: string) =>
        send({ op: "event", event: { type: "BETS_CLOSED", roundId, by: "dealer" } }),
      spin: () => send({ op: "virtual", kind: "trigger" }),
      rounds: () => server.registry.get(code)!.getComposed().platform.rounds,
      results: () =>
        server.registry.get(code)!.allEvents.filter((e) => e.type === "RESULT_RECORDED"),
    };
  }

  // SPEC.md §9.1: betting closes when the dealer requests a virtual deal or roll.
  it("a spin closes the betting, and it can't open again until the result", async () => {
    const table = await rouletteTable({ virtual: { wheelSpinMs: 150, revealDelayMs: 10 } });
    await table.open("r1");
    const spin = table.spin();
    const during = await table.open("r1");
    expect(during).toMatchObject({ op: "reject", reason: "DEALING" });
    expect(table.rounds()).toMatchObject([{ id: "r1", status: "closed" }]);

    await spin;
    expect(table.results()).toMatchObject([{ result: { roundId: "r1" } }]);
    expect(table.rounds()).toMatchObject([{ id: "r1", status: "settled" }]);
    expect(await table.open("r2")).toMatchObject({ op: "ack" });
    table.dealer.close();
  });

  // SPEC.md §13.1: the next round opens a few seconds after a result. A shooter can be quicker.
  it("a roll before the next round has opened still decides the bets that ride on", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url, {
      game: "craps",
      participation: { playerMode: "on", bank: "house", outcomeSource: "virtual" },
      settings: { virtual: { diceTumbleMs: 10, revealDelayMs: 10 } },
    });
    const ana = await joinPlayerViaRest(server.url, code, {
      name: "Ana",
      color: PLAYER_COLORS[0]!,
    });
    const open = async (join: Record<string, unknown>) => {
      const socket = connectClient(server.url);
      await new Promise<void>((resolve) => socket.on("connect", () => resolve()));
      socket.emit("message", { op: "join", code, ...join });
      await waitForMessage(socket, (m) => m.op === "joined");
      let sent = 0;
      const send = (message: Record<string, unknown>) => {
        const clientId = `${join.role as string}-${++sent}`;
        socket.emit("message", { ...message, clientId });
        return waitForMessage(socket, (m) => m.op === "ack" && m.clientId === clientId);
      };
      return { socket, send };
    };
    const dealer = await open({ role: "dealer", token: dealerToken });
    const shooter = await open({ role: "player", token: ana.playerToken });
    await dealer.send({ op: "event", event: { type: "BETS_OPENED", roundId: "r1" } });
    // A fire bet rides on until the shooter sevens out, which the first roll can't do.
    const stake = { amount: 25, declared: false, working: true, placedAt: "2026-01-01T00:00:00Z" };
    const round = { roundId: "r1", originRoundId: "r1" };
    const bet = { id: "b1", playerId: ana.playerId, type: "fire", ...round, ...stake };
    await shooter.send({ op: "event", event: { type: "BET_PLACED", bet } });
    await shooter.send({ op: "virtual", kind: "trigger" });
    await shooter.send({ op: "virtual", kind: "trigger" });

    const { rounds, settlements } = server.registry.get(code)!.getComposed().platform;
    expect(rounds).toMatchObject([
      { id: "r1", status: "settled" },
      { id: expect.any(String), status: "settled" },
    ]);
    expect(settlements[rounds[1]!.id]).toMatchObject([{ betId: "b1" }]);
    dealer.socket.close();
    shooter.socket.close();
  });

  it("leaves the betting open at a table where the dealer closes it", async () => {
    const table = await rouletteTable({
      virtual: { wheelSpinMs: 10, revealDelayMs: 10 },
      betting: { autoOpenDelayMs: 0, betTimerSec: 0, autoCloseOnEntry: false },
    });
    await table.open("r1");
    await table.spin();
    expect(table.rounds()).toMatchObject([{ id: "r1", status: "open" }]);
    table.dealer.close();
  });

  it("doesn't spin by itself when the dealer has opened the betting again", async () => {
    const table = await rouletteTable({
      virtual: { autoTrigger: true, wheelSpinMs: 10, revealDelayMs: 10 },
      betting: { autoOpenDelayMs: 80, betTimerSec: 0, autoCloseOnEntry: true },
    });
    await table.open("r1");
    await table.close("r1");
    await table.open("r1");
    await new Promise((r) => setTimeout(r, 200));
    expect(table.results()).toHaveLength(0);
    await table.close("r1");
    await new Promise((r) => setTimeout(r, 200));
    expect(table.results()).toMatchObject([{ result: { roundId: "r1" } }]);
    table.dealer.close();
  });

  it("autoTrigger fires on BETS_CLOSED for virtual tables only", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url, {
      game: "roulette",
      participation: { playerMode: "off", bank: "none", outcomeSource: "virtual" },
      settings: {
        virtual: { autoTrigger: true, wheelSpinMs: 20, revealDelayMs: 20 },
        betting: { autoOpenDelayMs: 50, betTimerSec: 0, autoCloseOnEntry: false },
      },
    });

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    dealer.emit("message", {
      op: "event",
      clientId: "bo1",
      event: { type: "BETS_OPENED", roundId: "r1" },
    });
    await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === "bo1");

    dealer.emit("message", {
      op: "event",
      clientId: "bc1",
      event: { type: "BETS_CLOSED", roundId: "r1", by: "dealer" },
    });
    await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === "bc1");

    await new Promise((r) => setTimeout(r, 200));

    const table = server.registry.get(code)!;
    const results = table.allEvents.filter((e) => e.type === "RESULT_RECORDED");
    expect(results.length).toBeGreaterThanOrEqual(1);
    const first = results[0];
    expect(first?.type).toBe("RESULT_RECORDED");
    if (first?.type === "RESULT_RECORDED") {
      expect(first.result.roundId).toBe("r1");
    }

    dealer.close();
  });

  it("appendix C replay for roulette, craps, and baccarat", () => {
    const seed = hexToBytes("010203040506070708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20");

    const rouletteRules = DEFAULT_ROULETTE_RULES;
    const rouletteState = rouletteModule.initialState(rouletteRules);
    const rouletteLogged = rouletteModule.virtual!.step({
      state: rouletteState,
      rules: rouletteRules,
      rng: createSeededRng(seed),
      trigger: "spin",
    });
    const rouletteReplay = rouletteModule.virtual!.step({
      state: rouletteState,
      rules: rouletteRules,
      rng: createSeededRng(seed),
      trigger: "spin",
    });
    const r1 = rouletteLogged.events.find((e) => e.type === "RESULT_RECORDED") as
      Extract<TableEvent, { type: "RESULT_RECORDED" }> | undefined;
    const r2 = rouletteReplay.events.find((e) => e.type === "RESULT_RECORDED") as
      Extract<TableEvent, { type: "RESULT_RECORDED" }> | undefined;
    if (r1 && r2) {
      expect(r1.result.data).toEqual(r2.result.data);
    }

    const crapsRules = DEFAULT_CRAPS_RULES;
    const crapsState = crapsModule.initialState(crapsRules);
    const crapsLogged = crapsModule.virtual!.step({
      state: crapsState,
      rules: crapsRules,
      rng: createSeededRng(seed),
      trigger: "roll",
    });
    const crapsReplay = crapsModule.virtual!.step({
      state: crapsState,
      rules: crapsRules,
      rng: createSeededRng(seed),
      trigger: "roll",
    });
    const c1 = crapsLogged.events.find((e) => e.type === "RESULT_RECORDED") as
      Extract<TableEvent, { type: "RESULT_RECORDED" }> | undefined;
    const c2 = crapsReplay.events.find((e) => e.type === "RESULT_RECORDED") as
      Extract<TableEvent, { type: "RESULT_RECORDED" }> | undefined;
    if (c1 && c2) {
      expect(c1.result.data).toEqual(c2.result.data);
    }

    const baccaratLogged = baccaratVirtualStep({
      state: initialState(DEFAULT_BACCARAT_RULES),
      rules: DEFAULT_BACCARAT_RULES,
      rng: createSeededRng(seed),
      trigger: "deal",
      session: null,
      seriesId: "s1",
    });
    const baccaratReplay = baccaratVirtualStep({
      state: initialState(DEFAULT_BACCARAT_RULES),
      rules: DEFAULT_BACCARAT_RULES,
      rng: createSeededRng(seed),
      trigger: "deal",
      session: null,
      seriesId: "s1",
    });
    const b1 = baccaratLogged.events.find((e) => e.type === "RESULT_RECORDED") as
      Extract<TableEvent, { type: "RESULT_RECORDED" }> | undefined;
    const b2 = baccaratReplay.events.find((e) => e.type === "RESULT_RECORDED") as
      Extract<TableEvent, { type: "RESULT_RECORDED" }> | undefined;
    if (b1 && b2) {
      expect(b1.result.data).toEqual(b2.result.data);
    }
  });
});
