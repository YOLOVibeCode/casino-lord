import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_TABLE_SETTINGS, stableStringify, replay } from "@casino-lord/core";
import { afterEach, describe, expect, it } from "vitest";
import { getModule, resolveRules } from "./modules.js";
import { createSqliteRepository } from "./persistence/sqlite.js";
import { hashToken } from "./tables/token.js";
import { resultRecordedEvent } from "./test-helpers/baccarat-result.js";
import { PLAYER_COLORS } from "@casino-lord/core";
import {
  connectClient,
  createPlayerModeTable,
  createTableViaRest,
  joinPlayerViaRest,
  startTestServer,
  waitForMessage,
} from "./test-helpers/server.js";

interface JoinedMessage {
  op: "joined";
  events?: Array<{ seq: number; type?: string }>;
  snapshot?: Array<{ seq: number; type?: string }>;
}

const servers: Array<Awaited<ReturnType<typeof startTestServer>>> = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server) {
      await server.close();
    }
  }
});

async function boot() {
  const server = await startTestServer();
  servers.push(server);
  return server;
}

describe("sync protocol", () => {
  it("create → display join → dealer emits 3 results → display receives seq 3..5", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const display = connectClient(server.url);
    await new Promise<void>((resolve) => display.on("connect", () => resolve()));
    display.emit("message", { op: "join", code, role: "display" });
    await waitForMessage(display, (m) => m.op === "joined");

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    const received: number[] = [];
    display.on("message", (msg) => {
      if (msg.op === "event" && msg.event?.type === "RESULT_RECORDED") {
        received.push(msg.event.seq);
      }
    });

    for (let i = 1; i <= 3; i++) {
      dealer.emit("message", {
        op: "event",
        clientId: `c${i}`,
        event: resultRecordedEvent(i, `r${i}`),
      });
      await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === `c${i}`);
    }

    await new Promise((r) => setTimeout(r, 100));
    expect(received).toEqual([3, 4, 5]);

    display.close();
    dealer.close();
  });

  it("duplicate clientId returns same seq and is not re-broadcast", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const display = connectClient(server.url);
    await new Promise<void>((resolve) => display.on("connect", () => resolve()));
    display.emit("message", { op: "join", code, role: "display" });
    await waitForMessage(display, (m) => m.op === "joined");

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    let broadcastCount = 0;
    display.on("message", (msg) => {
      if (msg.op === "event" && msg.event?.type === "RESULT_RECORDED") {
        broadcastCount += 1;
      }
    });

    const event = resultRecordedEvent(1, "r1");
    dealer.emit("message", { op: "event", clientId: "dup", event });
    const ack1 = await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === "dup");

    dealer.emit("message", { op: "event", clientId: "dup", event });
    const ack2 = await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === "dup");

    expect(ack1.seq).toBe(3);
    expect(ack2.seq).toBe(3);
    await new Promise((r) => setTimeout(r, 100));
    expect(broadcastCount).toBe(1);

    display.close();
    dealer.close();
  });

  it("rejects display emit", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    const display = connectClient(server.url);
    await new Promise<void>((resolve) => display.on("connect", () => resolve()));
    display.emit("message", { op: "join", code, role: "display" });
    await waitForMessage(display, (m) => m.op === "joined");

    display.emit("message", {
      op: "event",
      clientId: "x1",
      event: resultRecordedEvent(1, "r1"),
    });

    const reject = await waitForMessage(display, (m) => m.op === "reject");
    expect(reject.reason).toBeTruthy();

    display.close();
    dealer.close();
  });

  it("returns BAD_TOKEN for wrong dealer token", async () => {
    const server = await boot();
    const { code } = await createTableViaRest(server.url);

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: "bad-token" });

    const err = await waitForMessage(dealer, (m) => m.op === "error");
    expect(err.code).toBe("BAD_TOKEN");

    dealer.close();
  });

  it("returns DEALER_ACTIVE for second dealer without takeover", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const dealer1 = connectClient(server.url);
    await new Promise<void>((resolve) => dealer1.on("connect", () => resolve()));
    dealer1.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer1, (m) => m.op === "joined");

    const dealer2 = connectClient(server.url);
    await new Promise<void>((resolve) => dealer2.on("connect", () => resolve()));
    dealer2.emit("message", { op: "join", code, role: "dealer", token: dealerToken });

    const err = await waitForMessage(dealer2, (m) => m.op === "error");
    expect(err.code).toBe("DEALER_ACTIVE");

    dealer1.close();
    dealer2.close();
  });

  it("demotes first dealer on takeover and rejects their next emit", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const dealer1 = connectClient(server.url);
    await new Promise<void>((resolve) => dealer1.on("connect", () => resolve()));
    dealer1.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer1, (m) => m.op === "joined");

    const demotedPromise = waitForMessage(dealer1, (m) => m.op === "demoted");

    const dealer2 = connectClient(server.url);
    await new Promise<void>((resolve) => dealer2.on("connect", () => resolve()));
    dealer2.emit("message", {
      op: "join",
      code,
      role: "dealer",
      token: dealerToken,
      takeover: true,
    });
    await waitForMessage(dealer2, (m) => m.op === "joined");

    const demoted = await demotedPromise;
    expect(demoted.op).toBe("demoted");

    dealer1.emit("message", {
      op: "event",
      clientId: "d1",
      event: resultRecordedEvent(1, "r1"),
    });
    const reject = await waitForMessage(dealer1, (m) => m.op === "reject");
    expect(reject.reason).toBe("demoted");

    dealer1.close();
    dealer2.close();
  });

  it("returns delta on sinceSeq join and snapshot when gap", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    dealer.emit("message", {
      op: "event",
      clientId: "e1",
      event: resultRecordedEvent(1, "r1"),
    });
    await waitForMessage(dealer, (m) => m.op === "ack");

    const displayDelta = connectClient(server.url);
    await new Promise<void>((resolve) => displayDelta.on("connect", () => resolve()));
    displayDelta.emit("message", { op: "join", code, role: "display", sinceSeq: 2 });
    const joinedDelta = await waitForMessage<JoinedMessage>(displayDelta, (m) => m.op === "joined");
    expect(joinedDelta.events?.length).toBe(1);
    expect(joinedDelta.events?.[0]?.seq).toBe(3);
    expect(joinedDelta.snapshot).toBeUndefined();

    const displaySnap = connectClient(server.url);
    await new Promise<void>((resolve) => displaySnap.on("connect", () => resolve()));
    displaySnap.emit("message", { op: "join", code, role: "display", sinceSeq: 0 });
    const joinedSnap = await waitForMessage<JoinedMessage>(displaySnap, (m) => m.op === "joined");
    expect(joinedSnap.snapshot?.length).toBe(3);

    displayDelta.close();
    displaySnap.close();
    dealer.close();
  });

  it("rejects emits after SESSION_ENDED", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    dealer.emit("message", { op: "event", clientId: "end", event: { type: "SESSION_ENDED" } });
    await waitForMessage(dealer, (m) => m.op === "ack");

    dealer.emit("message", {
      op: "event",
      clientId: "after",
      event: resultRecordedEvent(1, "r1"),
    });
    const reject = await waitForMessage(dealer, (m) => m.op === "reject");
    expect(reject.reason).toBe("SESSION_ENDED");

    dealer.close();
  });

  it("allows read-only display and player joins after SESSION_ENDED", async () => {
    const server = await boot();
    const { code, dealerToken } = await createPlayerModeTable(server.url);
    const joined = await joinPlayerViaRest(server.url, code, {
      name: "Ana",
      color: PLAYER_COLORS[0]!,
    });

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    dealer.emit("message", { op: "event", clientId: "end", event: { type: "SESSION_ENDED" } });
    await waitForMessage(dealer, (m) => m.op === "ack");
    dealer.close();

    const display = connectClient(server.url);
    await new Promise<void>((resolve) => display.on("connect", () => resolve()));
    display.emit("message", { op: "join", code, role: "display" });
    const displayJoined = await waitForMessage<JoinedMessage>(display, (m) => m.op === "joined");
    const snapshotTypes = (displayJoined.snapshot ?? []).map((e) => e.type);
    expect(snapshotTypes).toContain("SESSION_ENDED");

    const player = connectClient(server.url);
    await new Promise<void>((resolve) => player.on("connect", () => resolve()));
    player.emit("message", {
      op: "join",
      code,
      role: "player",
      token: joined.playerToken,
    });
    const playerJoined = await waitForMessage<{ op: string; playerId?: string }>(
      player,
      (m) => m.op === "joined",
    );
    expect(playerJoined.playerId).toBe(joined.playerId);

    player.emit("message", {
      op: "event",
      clientId: "bet-after-end",
      event: {
        type: "BET_PLACED",
        bet: {
          id: "b-after",
          playerId: joined.playerId,
          roundId: "r1",
          type: "banker",
          amount: 100,
          declared: true,
          working: true,
          placedAt: new Date().toISOString(),
          originRoundId: "r1",
        },
      },
    });
    const playerReject = await waitForMessage(player, (m) => m.op === "reject");
    expect(playerReject.reason).toBe("SESSION_ENDED");

    const dealerRetry = connectClient(server.url);
    await new Promise<void>((resolve) => dealerRetry.on("connect", () => resolve()));
    dealerRetry.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    const dealerErr = await waitForMessage(dealerRetry, (m) => m.op === "error");
    expect(dealerErr.code).toBe("SESSION_ENDED");

    display.close();
    player.close();
    dealerRetry.close();
  });

  it("creates a craps table via POST /tables", async () => {
    const server = await boot();
    const response = await fetch(`${server.url}/tables`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        game: "craps",
        participation: { playerMode: "off", bank: "none", outcomeSource: "physical" },
      }),
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as { code: string };
    expect(body.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(getModule("craps")).not.toBeNull();
    expect(resolveRules("craps")).toEqual(expect.objectContaining({ maxOdds: "3-4-5x" }));
  });

  // SPEC-CRAPS §5.3: undoing a seven-out also takes back the shooter it started.
  it("numbers and exports the shooters as they stand after a seven-out is undone", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url, {
      game: "craps",
      participation: { playerMode: "off", bank: "none", outcomeSource: "physical" },
    });
    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    let sent = 0;
    const send = async (event: unknown): Promise<void> => {
      const clientId = `e${++sent}`;
      dealer.emit("message", { op: "event", clientId, event });
      await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === clientId);
    };
    const roll = (id: string, a: number, b: number) => {
      const data = { a, b, total: a + b, hard: a === b };
      const event = resultRecordedEvent(1, id) as { result: object };
      return send({ ...event, result: { ...event.result, data } });
    };
    const exported = async (n: number) => {
      const response = await fetch(`${server.url}/tables/${code}/export?series=${n}`, {
        headers: { Authorization: `Bearer ${dealerToken}` },
      });
      return response.ok ? (await response.text()).split("\n")[1] : response.status;
    };

    await roll("r1", 4, 4);
    await roll("r2", 3, 4);
    await send({ type: "SERIES_STARTED", seriesId: "s2", auto: true });
    expect([await exported(1), await exported(2)]).toEqual(["4-4 3-4", ""]);

    await send({ type: "RESULT_UNDONE", resultId: "r2" });
    await roll("r3", 2, 3);
    expect([await exported(1), await exported(2)]).toEqual(["4-4 2-3", 404]);
    const table = await (await fetch(`${server.url}/tables/${code}`)).json();
    expect(table).toMatchObject({ seriesNumber: 1, resultCount: 2 });
    dealer.close();
  });

  it("rate limits the 6th table create per minute", async () => {
    const server = await boot();
    const body = {
      game: "baccarat",
      participation: { playerMode: "off", bank: "none", outcomeSource: "physical" },
    };

    for (let i = 0; i < 5; i++) {
      const response = await fetch(`${server.url}/tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(201);
    }

    const blocked = await fetch(`${server.url}/tables`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(blocked.status).toBe(429);
  });

  it("player join → joined includes playerId and presence updates", async () => {
    const server = await boot();
    const { code, dealerToken } = await createPlayerModeTable(server.url);
    const joined = await joinPlayerViaRest(server.url, code, {
      name: "Ana",
      color: PLAYER_COLORS[0]!,
    });

    const display = connectClient(server.url);
    await new Promise<void>((resolve) => display.on("connect", () => resolve()));
    display.emit("message", { op: "join", code, role: "display" });
    await waitForMessage(display, (m) => m.op === "joined");

    const player = connectClient(server.url);
    await new Promise<void>((resolve) => player.on("connect", () => resolve()));
    player.emit("message", {
      op: "join",
      code,
      role: "player",
      token: joined.playerToken,
    });
    const joinMsg = await waitForMessage(player, (m) => m.op === "joined");
    expect(joinMsg.playerId).toBe(joined.playerId);

    const presence = await waitForMessage(
      display,
      (m) => m.op === "presence" && Array.isArray(m.players),
    );
    expect(presence.players).toEqual(
      expect.arrayContaining([{ id: joined.playerId, connected: true }]),
    );

    player.close();
    display.close();

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");
    dealer.close();
  });

  it("joinApproval admit and decline", async () => {
    const server = await boot();
    const createResponse = await fetch(`${server.url}/tables`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        game: "baccarat",
        participation: { playerMode: "on", bank: "none", outcomeSource: "physical" },
        settings: { players: { joinApproval: true } },
      }),
    });
    const { code, dealerToken } = (await createResponse.json()) as {
      code: string;
      dealerToken: string;
    };

    const joined = await joinPlayerViaRest(server.url, code, {
      name: "Cy",
      color: PLAYER_COLORS[2]!,
    });
    expect(joined.pending).toBe(true);

    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    const joinedMsg = await waitForMessage(dealer, (m) => m.op === "joined");
    expect(joinedMsg.pending).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: joined.playerId, name: "Cy" })]),
    );

    const player = connectClient(server.url);
    await new Promise<void>((resolve) => player.on("connect", () => resolve()));
    player.emit("message", {
      op: "join",
      code,
      role: "player",
      token: joined.playerToken,
    });
    await waitForMessage(player, (m) => m.op === "joined");

    dealer.emit("message", { op: "admit", playerId: joined.playerId, accept: true });
    const eventMsg = await waitForMessage(
      dealer,
      (m) =>
        m.op === "event" &&
        typeof m.event === "object" &&
        m.event !== null &&
        (m.event as { type?: string }).type === "PLAYER_JOINED",
    );
    expect((eventMsg.event as { player: { id: string } }).player.id).toBe(joined.playerId);

    player.close();
    dealer.close();
  });

  it("reissue invalidates old player token", async () => {
    const server = await boot();
    const { code, dealerToken } = await createPlayerModeTable(server.url);
    const joined = await joinPlayerViaRest(server.url, code, {
      name: "Dan",
      color: PLAYER_COLORS[3]!,
    });

    const reissue = await fetch(`${server.url}/tables/${code}/players/${joined.playerId}/reissue`, {
      method: "POST",
      headers: { Authorization: `Bearer ${dealerToken}` },
    });
    const { playerToken: newToken } = (await reissue.json()) as { playerToken: string };

    const oldClient = connectClient(server.url);
    await new Promise<void>((resolve) => oldClient.on("connect", () => resolve()));
    oldClient.emit("message", {
      op: "join",
      code,
      role: "player",
      token: joined.playerToken,
    });
    const err = await waitForMessage(oldClient, (m) => m.op === "error");
    expect(err.code).toBe("BAD_TOKEN");
    oldClient.close();

    const newClient = connectClient(server.url);
    await new Promise<void>((resolve) => newClient.on("connect", () => resolve()));
    newClient.emit("message", {
      op: "join",
      code,
      role: "player",
      token: newToken,
    });
    const ok = await waitForMessage(newClient, (m) => m.op === "joined");
    expect(ok.playerId).toBe(joined.playerId);
    newClient.close();
  });

  it("player ownership rejects foreign bet", async () => {
    const server = await boot();
    const { code } = await createPlayerModeTable(server.url);
    const joined = await joinPlayerViaRest(server.url, code, {
      name: "Eve",
      color: PLAYER_COLORS[4]!,
    });

    const player = connectClient(server.url);
    await new Promise<void>((resolve) => player.on("connect", () => resolve()));
    player.emit("message", {
      op: "join",
      code,
      role: "player",
      token: joined.playerToken,
    });
    await waitForMessage(player, (m) => m.op === "joined");

    player.emit("message", {
      op: "event",
      clientId: "bet1",
      event: {
        type: "BET_PLACED",
        bet: {
          id: "b1",
          playerId: "other-player",
          roundId: "r1",
          type: "banker",
          amount: 100,
          declared: true,
          working: true,
          placedAt: new Date().toISOString(),
          originRoundId: "r1",
        },
      },
    });
    const reject = await waitForMessage(player, (m) => m.op === "reject");
    expect(reject.reason).toContain("mismatch");
    player.close();
  });

  it("export requires valid dealer token", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);

    const unauthorized = await fetch(`${server.url}/tables/${code}/export?series=1`);
    expect(unauthorized.status).toBe(401);

    const bad = await fetch(`${server.url}/tables/${code}/export?series=1`, {
      headers: { Authorization: "Bearer wrong" },
    });
    expect(bad.status).toBe(401);

    const ok = await fetch(`${server.url}/tables/${code}/export?series=1`, {
      headers: { Authorization: `Bearer ${dealerToken}` },
    });
    expect(ok.status).toBe(200);
    const text = await ok.text();
    expect(text).toContain("#casino-lord v3");
  });

  it("starts every table at series 1, so New Shoe before the first hand is series 2", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);
    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    const joined = await waitForMessage<JoinedMessage>(dealer, (m) => m.op === "joined");
    expect(joined.snapshot?.map((e) => e.type)).toEqual(["TABLE_CREATED", "SERIES_STARTED"]);

    const newShoe = async (clientId: string): Promise<number> => {
      const event = { type: "SERIES_STARTED", seriesId: clientId };
      dealer.emit("message", { op: "event", clientId, event });
      await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === clientId);
      const response = await fetch(`${server.url}/tables/${code}`);
      return ((await response.json()) as { seriesNumber: number }).seriesNumber;
    };

    expect(await newShoe("second-shoe")).toBe(2);
    expect(await newShoe("third-shoe")).toBe(3);
    dealer.close();
  });
});

describe("sqlite restart", () => {
  it("reopens with identical composed state", async () => {
    const sqlitePath = `/tmp/casino-lord-restart-${Date.now()}.db`;
    const server1 = await startTestServer({ persist: "sqlite", sqlitePath });
    const { code, dealerToken } = await createTableViaRest(server1.url);

    const dealer = connectClient(server1.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    dealer.emit("message", {
      op: "event",
      clientId: "e1",
      event: resultRecordedEvent(1, "r1"),
    });
    await waitForMessage(dealer, (m) => m.op === "ack");
    dealer.close();

    const table1 = server1.registry.get(code)!;
    const state1 = stableStringify(table1.getComposed());
    await server1.close();

    const server2 = await startTestServer({ persist: "sqlite", sqlitePath });
    servers.push(server2);

    const table2 = server2.registry.get(code)!;
    const state2 = stableStringify(table2.getComposed());
    expect(state2).toBe(state1);

    const module = getModule("baccarat")!;
    const replayState = stableStringify(
      replay([...table2.allEvents], module, resolveRules("baccarat"), { code }),
    );
    expect(replayState).toBe(state1);
  });

  it("numbers and exports the first series of a table saved without a series start", async () => {
    const sqlitePath = join(tmpdir(), `casino-lord-no-start-${Date.now()}.db`);
    const code = "ABC234";
    const dealerToken = "saved-table-token";
    const at = "2026-01-01T00:00:00.000Z";
    const participation = {
      playerMode: "off",
      bank: "none",
      outcomeSource: "physical",
    } as const;
    const saved = createSqliteRepository(sqlitePath);
    saved.createTable({
      code,
      game: "baccarat",
      participation,
      dealerTokenHash: hashToken(dealerToken),
      createdAt: at,
      lastSeenAt: new Date().toISOString(),
    });
    saved.saveEvent(code, {
      seq: 1,
      at,
      type: "TABLE_CREATED",
      game: "baccarat",
      participation,
      settings: { ...DEFAULT_TABLE_SETTINGS, participation },
    });

    const server = await startTestServer({ persist: "sqlite", sqlitePath });
    servers.push(server);
    const dealer = connectClient(server.url);
    await new Promise<void>((resolve) => dealer.on("connect", () => resolve()));
    dealer.emit("message", { op: "join", code, role: "dealer", token: dealerToken });
    await waitForMessage(dealer, (m) => m.op === "joined");

    const send = async (clientId: string, event: unknown): Promise<void> => {
      dealer.emit("message", { op: "event", clientId, event });
      await waitForMessage(dealer, (m) => m.op === "ack" && m.clientId === clientId);
    };
    const seriesNumber = async (): Promise<number> => {
      const response = await fetch(`${server.url}/tables/${code}`);
      return ((await response.json()) as { seriesNumber: number }).seriesNumber;
    };

    await send("e1", resultRecordedEvent(1, "r1"));
    expect(await seriesNumber()).toBe(1);
    await send("e2", { type: "SERIES_STARTED", seriesId: "second-shoe" });
    expect(await seriesNumber()).toBe(2);
    dealer.close();

    const exportSeries = (n: number) =>
      fetch(`${server.url}/tables/${code}/export?series=${n}`, {
        headers: { Authorization: `Bearer ${dealerToken}` },
      });
    const first = await (await exportSeries(1)).text();
    expect(first).toContain("series=1 ");
    expect(first).toContain("seriesId=series-1");
    const second = await (await exportSeries(2)).text();
    expect(second).toContain("series=2 ");
    expect(second).toContain("seriesId=second-shoe");
    expect((await exportSeries(3)).status).toBe(404);
  });
});
