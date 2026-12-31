import "fake-indexeddb/auto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS, stableStringify, type GameId } from "@casino-lord/core";
import {
  createTableViaRest,
  joinPlayerViaRest,
  startTestServer,
  type StartTestServerOptions,
} from "../../../sync/src/test-helpers/server.js";
import { getGame } from "./games.js";
import { composedStateFingerprint } from "./store.js";
import {
  createSyncedTableStore,
  disconnectSyncStoreForTest,
  getSyncSocketForTest,
  reconnectSyncStoreForTest,
  waitForSyncReady,
} from "./synced-store.js";
import type { SyncStore } from "./sync-store-types.js";

const resolveModule = (game: GameId) => getGame(game)!.module!;
const HOUSE = { playerMode: "on", bank: "house", outcomeSource: "physical" } as const;

const cleanup: Array<() => unknown> = [];
afterEach(async () => {
  while (cleanup.length > 0) await cleanup.pop()!();
});

/** A roulette table online, with whoever a test sits down at it. */
async function openTable(options: StartTestServerOptions = {}) {
  const server = await startTestServer(options);
  cleanup.push(() => server.close());
  const { code, dealerToken } = await createTableViaRest(server.url, {
    game: "roulette",
    participation: HOUSE,
  });
  const screen = async (
    role: "dealer" | "player" | "display",
    token?: string,
    url = server.url,
  ): Promise<SyncStore> => {
    const store = createSyncedTableStore({
      code,
      role,
      syncUrl: url,
      resolveModule,
      ...(token !== undefined ? { token } : {}),
    });
    cleanup.push(() => store.destroy());
    await waitForSyncReady(store);
    return store;
  };
  const player = async (name: string, seat: number) => {
    const color = PLAYER_COLORS[seat]!;
    const { playerId, playerToken } = await joinPlayerViaRest(server.url, code, { name, color });
    const store = await screen("player", playerToken);
    let bets = 0;
    const bet = () => {
      const id = `${name}-${++bets}`;
      const placedAt = "2026-01-01T00:00:00.000Z";
      const stake = { type: "red", amount: 100, declared: false, working: false, placedAt };
      const bet = { id, playerId, roundId: "r1", originRoundId: "r1", ...stake };
      store.emit({ type: "BET_PLACED", bet });
    };
    return { store, bet };
  };
  const table = () => server.registry.get(code)!;
  /** Every screen shows exactly what the server has. */
  const agree = (...screens: SyncStore[]) =>
    vi.waitFor(
      () => {
        const truth = stableStringify(table().getComposed());
        for (const store of screens) expect(composedStateFingerprint(store)).toBe(truth);
      },
      { timeout: 3_000 },
    );
  return { server, code, dealerToken, screen, player, table, agree };
}

describe("events that cross on the way", () => {
  it("two bets and the dealer's close reach every screen", async () => {
    const { dealerToken, screen, player, table, agree } = await openTable();
    const dealer = await screen("dealer", dealerToken);
    const tv = await screen("display");
    const ana = await player("Ana", 0);
    const ben = await player("Ben", 1);
    dealer.emit({ type: "BETS_OPENED", roundId: "r1" });
    await agree(dealer, tv, ana.store, ben.store);

    // Nobody has heard of the others' taps when they tap.
    ana.bet();
    ben.bet();
    dealer.emit({ type: "BETS_CLOSED", roundId: "r1", by: "dealer" });
    dealer.record({ pocket: 32 }, { quick: false });

    await agree(dealer, tv, ana.store, ben.store);
    const { platform } = table().getComposed();
    expect(platform.bets).toHaveLength(2);
    expect(Object.values(platform.bankrolls)).toEqual([600, 600]);
  });

  it("many taps at once end the same everywhere, with our own shown at once", async () => {
    const { dealerToken, screen, player, table, agree } = await openTable();
    const dealer = await screen("dealer", dealerToken);
    const people = await Promise.all(["Ana", "Ben", "Cal", "Dee"].map((n, i) => player(n, i)));
    dealer.emit({ type: "BETS_OPENED", roundId: "r1" });
    await agree(dealer, ...people.map((p) => p.store));

    for (let i = 0; i < 4; i++) {
      for (const { store, bet } of people) {
        const before = store.getComposed().platform.bets.length;
        bet();
        expect(store.getComposed().platform.bets.length).toBe(before + 1);
      }
      await new Promise((r) => setTimeout(r, 3));
    }
    await agree(dealer, ...people.map((p) => p.store));
    expect(table().getComposed().platform.bets).toHaveLength(16);
  });

  it("a refused event goes, and leaves what came in meanwhile", async () => {
    const { dealerToken, screen, player, agree } = await openTable();
    const dealer = await screen("dealer", dealerToken);
    const ana = await player("Ana", 0);
    dealer.emit({ type: "BETS_OPENED", roundId: "r1" });
    await agree(dealer, ana.store);

    ana.bet();
    dealer.emit({ type: "RESULT_RECORDED", result: { data: { pocket: "nonsense" } } });
    await vi.waitFor(() => expect(dealer.getRejectReason()).toBe("invalid result payload"));
    await agree(dealer, ana.store);
    expect(dealer.getComposed().platform.bets).toHaveLength(1);
  });
});

describe("what the dealer is entering", () => {
  const pick = (pending: number) => ({
    type: "LIVE_INPUT" as const,
    payload: { pending },
    source: "dealer",
  });
  const shown = (store: SyncStore) =>
    (store.getComposed().module as { livePending: number | null }).livePending;

  it("doesn't go back to an earlier tap when the server repeats it", async () => {
    const { dealerToken, screen, agree } = await openTable();
    const dealer = await screen("dealer", dealerToken);
    const tv = await screen("display");
    const seen: Array<number | null> = [];
    for (const pocket of [4, 17, 32]) dealer.emit(pick(pocket));
    dealer.subscribe(() => seen.push(shown(dealer)));
    await agree(dealer, tv);
    expect(shown(tv)).toBe(32);
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([32]));
  });

  it("survives a result that is still on its way, and offline taps are not sent later", async () => {
    const { dealerToken, screen, table, agree } = await openTable();
    const dealer = await screen("dealer", dealerToken);
    dealer.emit(pick(17));
    dealer.record({ pocket: 17 }, { quick: false });
    expect(shown(dealer)).toBeNull();
    dealer.emit(pick(5));
    const seen = new Set([shown(dealer)]);
    dealer.subscribe(() => seen.add(shown(dealer)));
    await agree(dealer);
    expect(seen).toEqual(new Set([5]));

    disconnectSyncStoreForTest(dealer);
    await vi.waitFor(() => expect(dealer.getConnectionState()).not.toBe("connected"));
    for (const pocket of [8, 9]) dealer.emit(pick(pocket));
    dealer.record({ pocket: 9 }, { quick: false });
    expect(shown(dealer)).toBeNull();
    const before = table().allEvents.length;
    reconnectSyncStoreForTest(dealer);
    await agree(dealer);
    await vi.waitFor(() => expect(table().allEvents.length).toBe(before + 1));
    expect(table().allEvents.at(-1)?.type).toBe("RESULT_RECORDED");
  });
});

describe("a connection that comes and goes", () => {
  it("sends again what was on its way, once", async () => {
    const { dealerToken, screen, player, table, agree } = await openTable();
    const dealer = await screen("dealer", dealerToken);
    const ana = await player("Ana", 0);
    dealer.emit({ type: "BETS_OPENED", roundId: "r1" });
    await agree(dealer, ana.store);

    // The first bet arrives, but not the word that it did; the second never leaves the phone.
    const socket = getSyncSocketForTest(ana.store)!;
    const heard = socket.listeners("message");
    socket.removeAllListeners("message");
    ana.bet();
    await vi.waitFor(() => expect(table().getComposed().platform.bets).toHaveLength(1));
    const emit = socket.emit.bind(socket);
    socket.emit = (() => socket) as typeof socket.emit;
    ana.bet();
    socket.emit = emit;
    for (const listener of heard) socket.on("message", listener);
    disconnectSyncStoreForTest(ana.store);
    await vi.waitFor(() => expect(ana.store.getConnectionState()).not.toBe("connected"));
    reconnectSyncStoreForTest(ana.store);

    await vi.waitFor(() => expect(table().getComposed().platform.bets).toHaveLength(2));
    await agree(dealer, ana.store);
  });

  it("keeps what the dealer recorded offline when the page is loaded again", async () => {
    const { dealerToken, screen, table, agree } = await openTable();
    const dealer = await screen("dealer", dealerToken);
    dealer.record({ pocket: 1 }, { quick: true });
    await agree(dealer);
    disconnectSyncStoreForTest(dealer);
    await vi.waitFor(() => expect(dealer.getConnectionState()).not.toBe("connected"));
    dealer.record({ pocket: 2 }, { quick: true });
    dealer.record({ pocket: 3 }, { quick: true });
    await new Promise((r) => setTimeout(r, 100));
    dealer.destroy();

    const again = await screen("dealer", dealerToken);
    const pockets = () =>
      table()
        .getComposed()
        .platform.currentSeriesResults.map((r) => (r.data as { pocket: number }).pocket);
    await vi.waitFor(() => expect(pockets()).toEqual([1, 2, 3]));
    await agree(again);

    // They are off the list: loading the page once more doesn't record them twice.
    await new Promise((r) => setTimeout(r, 100));
    again.destroy();
    await agree(await screen("dealer", dealerToken));
    expect(pockets()).toEqual([1, 2, 3]);
  });

  // The server saves no live input, so the numbers in a saved log have gaps.
  it("opens a table after the server has restarted", async () => {
    const sqlitePath = join(tmpdir(), `casino-lord-restart-${Date.now()}.db`);
    const { server, code, dealerToken, screen, agree } = await openTable({
      persist: "sqlite",
      sqlitePath,
    });
    const dealer = await screen("dealer", dealerToken);
    dealer.emit({ type: "LIVE_INPUT", payload: { pending: 17 }, source: "dealer" });
    dealer.record({ pocket: 17 }, { quick: false });
    dealer.record({ pocket: 18 }, { quick: false });
    await agree(dealer);
    dealer.destroy();
    await server.close();

    const restarted = await startTestServer({ persist: "sqlite", sqlitePath });
    cleanup.push(() => restarted.close());
    const tv = await screen("display", undefined, restarted.url);
    const table = restarted.registry.get(code)!;
    await vi.waitFor(() =>
      expect(composedStateFingerprint(tv)).toBe(stableStringify(table.getComposed())),
    );
    expect(tv.getComposed().platform.currentSeriesResults).toHaveLength(2);
  });
});
