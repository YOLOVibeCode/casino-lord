import { describe, expect, it } from "vitest";
import { ROULETTE_BET_IDS } from "../bet-target.js";
import { DEFAULT_ROULETTE_RULES } from "../rules.js";
import { betTargetSchema } from "../schemas.js";
import { settleOne } from "../test-helpers.js";
import { wheelOrder } from "../wheel.js";
import {
  betPayloadFromZone,
  enumerateFeltZones,
  isZoneAllowed,
  targetFromZoneId,
  zoneIdForTarget,
} from "./felt-bet.js";

const AMERICAN_RULES = { ...DEFAULT_ROULETTE_RULES, wheel: "american" as const };

const CTX = {
  playerId: "p1",
  roundId: "r1",
  amount: 100,
  declared: false,
  originRoundId: "r1",
};

describe("felt-bet helpers", () => {
  it("enumerates every catalogue bet id with valid targets", () => {
    const euZones = enumerateFeltZones(DEFAULT_ROULETTE_RULES);
    const kinds = new Set(euZones.map((z) => z.type));
    for (const id of ROULETTE_BET_IDS) {
      if (id === "top_line") continue;
      expect(kinds.has(id)).toBe(true);
    }

    const usZones = enumerateFeltZones(AMERICAN_RULES);
    const usKinds = new Set(usZones.map((z) => z.type));
    expect(usKinds.has("top_line")).toBe(true);
    expect(usKinds.has("basket")).toBe(false);
    expect(usKinds.has("voisins")).toBe(false);
  });

  it("round-trips zone ids for representative targets", () => {
    const samples = enumerateFeltZones(DEFAULT_ROULETTE_RULES).slice(0, 20);
    for (const zone of samples) {
      const parsed = targetFromZoneId(zone.zoneId, DEFAULT_ROULETTE_RULES);
      expect(parsed).not.toBeNull();
      expect(zoneIdForTarget(zone.type, parsed!)).toBe(zone.zoneId);
    }
  });

  it("emits PlacedBet payloads that validate against betTargetSchema", () => {
    for (const zone of enumerateFeltZones(DEFAULT_ROULETTE_RULES)) {
      const payload = betPayloadFromZone(zone.zoneId, CTX, DEFAULT_ROULETTE_RULES);
      expect(payload).not.toBeNull();
      expect(payload!.type).toBe(zone.type);
      expect(betTargetSchema.parse(payload!.target)).toEqual(payload!.target);
    }
  });

  it("disallows basket on American wheel", () => {
    expect(isZoneAllowed("basket", AMERICAN_RULES)).toBe("Basket is EU/FR only");
    expect(betPayloadFromZone("basket", CTX, AMERICAN_RULES)).toBeNull();
  });

  it("disallows call bets when allowCallBets is false", () => {
    const rules = { ...DEFAULT_ROULETTE_RULES, allowCallBets: false };
    expect(isZoneAllowed("voisins", rules)).toBe("Call bets not available");
  });

  // SPEC-ROULETTE.md §13.1: the chip is the unit, and the slip shows the total.
  it.each([
    ["voisins", 9],
    ["tiers", 6],
    ["orphelins", 5],
    ["jeu_zero", 4],
    ["neighbours:17", 5],
  ])("%s puts the chip on each of its %i units, and every unit pays in full", (zoneId, units) => {
    const rules = DEFAULT_ROULETTE_RULES;
    const { type, target, amount } = betPayloadFromZone(zoneId, { ...CTX, amount: 5 }, rules)!;
    expect(amount).toBe(5 * units);

    // Over one spin of each of the 37 numbers, any fair-table bet gets back 36 times its stake.
    const returned = wheelOrder(rules).map(
      (pocket) => settleOne(type, amount, pocket, rules, target!).returned,
    );
    expect(returned.reduce((sum, chips) => sum + chips, 0)).toBe(36 * amount);
  });
});
