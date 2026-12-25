import { PLAYER_COLORS } from "@casino-lord/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  connectClient,
  createTableViaRest,
  joinPlayerViaRest,
  startTestServer,
  waitForMessage,
} from "./test-helpers/server.js";

/**
 * Virtual blackjack with players (SPEC-BLACKJACK §13.4): the dealer deals every seated
 * player, turns go seat by seat, and only the player whose seat is up may act.
 */

const servers: Array<Awaited<ReturnType<typeof startTestServer>>> = [];
afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.close();
});

type Msg = Record<string, unknown> & { op?: string; clientId?: string; reason?: string };
type Socket = ReturnType<typeof connectClient>;
interface LiveBlackjack {
  liveInput: {
    seats: Record<string, unknown>;
    virtual?: { phase: string; currentSeat: number | null; activeSeats: number[] };
  };
  rounds: Array<{ data: { seats: Record<string, unknown> } }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let nextId = 0;

async function join(url: string, code: string, role: string, token: string): Promise<Socket> {
  const socket = connectClient(url);
  await new Promise<void>((resolve) => socket.on("connect", () => resolve()));
  socket.emit("message", { op: "join", code, role, token });
  await waitForMessage(socket, (m: Msg) => m.op === "joined");
  return socket;
}

/** Sends one virtual message, retrying while the server is mid-deal or rate limiting. */
async function sendVirtual(socket: Socket, kind: string, payload?: unknown): Promise<Msg> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const clientId = `v${nextId++}`;
    socket.emit("message", { op: "virtual", kind, clientId, ...(payload ? { payload } : {}) });
    const reply = await waitForMessage(socket, (m: Msg) => m.clientId === clientId);
    if (reply.reason !== "DEALING" && reply.reason !== "rate limit exceeded") return reply;
    await sleep(300);
  }
  throw new Error("server stayed busy");
}

async function seatedTable(settings: Record<string, unknown> = {}) {
  const server = await startTestServer({ enableVirtual: true });
  servers.push(server);
  const { code, dealerToken } = await createTableViaRest(server.url, {
    game: "blackjack",
    participation: { playerMode: "on", bank: "none", outcomeSource: "virtual" },
    settings: { virtual: { revealDelayMs: 5, ...settings } },
  });
  const sockets: Record<number, Socket> = {};
  for (const [seat, name] of [
    [3, "Ana"],
    [5, "Ben"],
  ] as const) {
    const joined = await joinPlayerViaRest(server.url, code, {
      name,
      color: PLAYER_COLORS[seat]!,
    });
    const socket = await join(server.url, code, "player", joined.playerToken);
    socket.emit("message", {
      op: "event",
      clientId: `seat-${seat}`,
      event: { type: "PLAYER_UPDATED", playerId: joined.playerId, patch: { seat } },
    });
    expect((await waitForMessage(socket, (m: Msg) => m.clientId === `seat-${seat}`)).op).toBe(
      "ack",
    );
    sockets[seat] = socket;
  }
  const dealer = await join(server.url, code, "dealer", dealerToken);
  const table = server.registry.get(code)!;
  const live = () => table.getComposed().module as LiveBlackjack;
  return { dealer, sockets, live };
}

/** Deals rounds until one reaches a player's turn (a dealer blackjack ends a round early). */
async function dealToPlayerTurn(dealer: Socket, live: () => LiveBlackjack): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (live().liveInput.virtual?.phase === "player") return;
    expect((await sendVirtual(dealer, "trigger")).op).toBe("ack");
    await sleep(60);
  }
  throw new Error("no player turn after 40 deals");
}

describe("virtual blackjack with seated players", () => {
  it("deals every seated player, and only the player whose seat is up may act", async () => {
    const { dealer, sockets, live } = await seatedTable();
    await dealToPlayerTurn(dealer, live);

    expect(live().liveInput.virtual?.activeSeats).toEqual([3, 5]);
    expect(Object.keys(live().liveInput.seats).sort()).toEqual(["3", "5"]);

    const up = live().liveInput.virtual!.currentSeat!;
    const waiting = up === 3 ? 5 : 3;
    const wrong = await sendVirtual(sockets[waiting]!, "action", { action: "stand" });
    expect(wrong).toMatchObject({ op: "reject", reason: "not authorized" });

    const right = await sendVirtual(sockets[up]!, "action", { action: "stand" });
    expect(right.op).toBe("ack");
    await sleep(60);
    const after = live().liveInput.virtual;
    // The turn moved on from the seat that stood (or the round finished).
    expect(after?.phase !== "player" || after.currentSeat !== up).toBe(true);
  });

  it("stands for a player who lets the turn timer run out", async () => {
    const { dealer, live } = await seatedTable({ actionTimerSec: 1 });
    await dealToPlayerTurn(dealer, live);
    const up = live().liveInput.virtual!.currentSeat;
    const roundsBefore = live().rounds.length;

    for (let i = 0; i < 30; i++) {
      const v = live().liveInput.virtual;
      if (live().rounds.length > roundsBefore || v?.phase !== "player" || v.currentSeat !== up) {
        return;
      }
      await sleep(100);
    }
    throw new Error(`seat ${up} still had the turn 3 s after a 1 s timer`);
  });
});
