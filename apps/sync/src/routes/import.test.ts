import { PLAYER_COLORS } from "@casino-lord/core";
import { afterEach, describe, expect, it } from "vitest";
import { IMPORT_LIMIT } from "../rate-limit.js";
import { resultRecordedEvent } from "../test-helpers/baccarat-result.js";
import {
  createTableViaRest,
  joinPlayerViaRest,
  PLAYER_MODE_PARTICIPATION,
  startTestServer,
} from "../test-helpers/server.js";

const servers: Array<Awaited<ReturnType<typeof startTestServer>>> = [];

afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.close();
});

async function boot() {
  const server = await startTestServer();
  servers.push(server);
  return server;
}

const results = (count: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: count }, (_, i) => ({
    ...resultRecordedEvent(i + 1, `r${i}`).result,
    ...extra,
  }));

async function post(url: string, code: string, token: string, body: unknown) {
  const response = await fetch(`${url}/tables/${code}/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe("POST /tables/:code/import", () => {
  const recorded = (server: Awaited<ReturnType<typeof boot>>, code: string) =>
    server.registry.get(code)!.allEvents.filter((e) => e.type === "RESULT_RECORDED");

  it("adds the series once, however often the same request arrives", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);
    const body = { results: results(80) };

    expect(await post(server.url, code, dealerToken, body)).toEqual({
      status: 201,
      body: { imported: 80 },
    });
    expect((await post(server.url, code, dealerToken, body)).body).toEqual({ imported: 0 });
    expect(recorded(server, code)).toHaveLength(80);
  });

  it("needs the dealer's token: a player's is refused", async () => {
    const server = await boot();
    const { code } = await createTableViaRest(server.url, {
      game: "baccarat",
      participation: PLAYER_MODE_PARTICIPATION,
    });
    const { playerToken } = await joinPlayerViaRest(server.url, code, {
      name: "Ana",
      color: PLAYER_COLORS[0]!,
    });
    for (const token of [playerToken, "", "nonsense"]) {
      const refused = await post(server.url, code, token, { results: results(1) });
      expect(refused).toEqual({ status: 401, body: { error: "BAD_TOKEN" } });
    }
    expect(recorded(server, code)).toHaveLength(0);
  });

  it("adds nothing when one result is bad", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);
    const bad = [...results(3), ...results(1, { id: "bad", data: { outcome: "X" } })];
    expect(await post(server.url, code, dealerToken, { results: bad })).toEqual({
      status: 400,
      body: { error: "invalid result payload" },
    });
    expect((await post(server.url, code, dealerToken, { results: [] })).status).toBe(400);
    expect(recorded(server, code)).toHaveLength(0);
  });

  it("never settles a betting round", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);
    await post(server.url, code, dealerToken, { results: results(1, { roundId: "r-open" }) });
    expect(recorded(server, code)[0]).not.toHaveProperty("result.roundId");
  });

  it("is refused where the app deals, and after the session has ended", async () => {
    const server = await boot();
    const virtual = await createTableViaRest(server.url, {
      game: "baccarat",
      participation: { playerMode: "off", bank: "none", outcomeSource: "virtual" },
    });
    expect(
      await post(server.url, virtual.code, virtual.dealerToken, { results: results(1) }),
    ).toEqual({ status: 409, body: { error: "MIXED_SERIES" } });

    const ended = await createTableViaRest(server.url);
    server.registry.appendEvents(ended.code, [{ type: "SESSION_ENDED" }], "end");
    expect(await post(server.url, ended.code, ended.dealerToken, { results: results(1) })).toEqual({
      status: 409,
      body: { error: "SESSION_ENDED" },
    });
  });

  it("limits how often a table can import", async () => {
    const server = await boot();
    const { code, dealerToken } = await createTableViaRest(server.url);
    for (let i = 0; i < IMPORT_LIMIT; i += 1) {
      const body = { results: results(1, { id: `n${i}` }) };
      expect((await post(server.url, code, dealerToken, body)).status).toBe(201);
    }
    expect((await post(server.url, code, dealerToken, { results: results(1) })).status).toBe(429);
  });
});
