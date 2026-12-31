import { describe, expect, it } from "vitest";
import {
  DEFAULT_TABLE_SETTINGS,
  canUndoResult,
  createSeededRng,
  getBankroll,
  getChipsInPlay,
  getChipsOnFelt,
  getCurrentRound,
  getLastResult,
  isBetOnFelt,
  replay,
  ridesOn,
  type PlatformState,
  type TableEvent,
  type TableEventType,
} from "@casino-lord/core";
import type { CrapsBetTarget } from "./bet-target.js";
import { crapsEndsSeries } from "./confirm.js";
import { normalizeResult } from "./engine.js";
import { crapsModule } from "./module.js";
import { DEFAULT_CRAPS_RULES } from "./rules.js";
import type { Face } from "./types.js";

const BUY_IN = 1000;
const STAKE = 100;

/**
 * A physical craps table with a house bank, one betting round per roll. Ana is the first
 * shooter; `others` have the dice after her, in order.
 */
class Table {
  readonly events: TableEvent[] = [];
  private rounds = 0;
  private bets = 0;

  constructor(others: readonly string[] = []) {
    const participation = { playerMode: "on", bank: "house", outcomeSource: "physical" };
    const settings = { ...DEFAULT_TABLE_SETTINGS, participation };
    this.add({ type: "TABLE_CREATED", game: "craps", participation, settings });
    this.add({ type: "SERIES_STARTED", seriesId: "s1" });
    this.add({
      type: "PLAYER_JOINED",
      player: { id: "p1", name: "Ana", color: "#f00", status: "active", joinedAt: this.at() },
    });
    this.add({ type: "BANK_ISSUED", playerId: "p1", amount: BUY_IN, reason: "buyin" });
    for (const name of others) {
      const player = { id: name, name, color: "#0f0", status: "active", joinedAt: this.at() };
      this.add({ type: "PLAYER_JOINED", player });
    }
    this.open();
  }

  private at(): string {
    return new Date(Date.UTC(2026, 0, 1, 0, 0, this.events.length)).toISOString();
  }

  add(body: Record<string, unknown> & { type: TableEventType }): void {
    this.events.push({ seq: this.events.length + 1, at: this.at(), ...body } as TableEvent);
  }

  open(): void {
    this.rounds += 1;
    this.add({ type: "BETS_OPENED", roundId: `r${this.rounds}` });
  }

  bet(type: string, target?: CrapsBetTarget): string {
    this.bets += 1;
    const id = `${type}-${this.bets}`;
    const roundId = `r${this.rounds}`;
    this.add({
      type: "BET_PLACED",
      bet: {
        id,
        playerId: "p1",
        roundId,
        type,
        ...(target ? { target } : {}),
        amount: STAKE,
        declared: false,
        working: true,
        placedAt: this.at(),
        originRoundId: roundId,
      },
    });
    return id;
  }

  private result(id: string, a: number, b: number) {
    const data = { a, b, total: a + b, hard: a === b };
    const index = 0;
    return {
      id,
      index,
      recordedAt: this.at(),
      quick: false,
      source: "physical",
      by: "dealer",
      data,
    };
  }

  /**
   * Rolls for the round in play, without opening the next one. A seven-out starts the next
   * shooter, as on the dealer's screen (SPEC-CRAPS §3.2). Returns the result's id.
   */
  roll(a: number, b: number): string {
    const id = `roll-${this.events.length}`;
    const { module, platform } = this.state();
    const round = getCurrentRound(platform)!;
    const data = normalizeResult({ a: a as Face, b: b as Face });
    const sevenOut = crapsEndsSeries(module, data, DEFAULT_CRAPS_RULES);
    if (round.status === "open") {
      this.add({ type: "BETS_CLOSED", roundId: round.id, by: "dealer" });
    }
    this.add({ type: "RESULT_RECORDED", result: { ...this.result(id, a, b), roundId: round.id } });
    if (sevenOut) this.add({ type: "SERIES_STARTED", seriesId: `after-${id}`, auto: true });
    return id;
  }

  /** Rolls, and opens the next round as the table does by itself. */
  play(a: number, b: number): string {
    const id = this.roll(a, b);
    this.open();
    return id;
  }

  edit(id: string, a: number, b: number): void {
    this.add({ type: "RESULT_EDITED", result: this.result(id, a, b) });
  }

  /** Undo last, as the dealer's button does it. */
  undo(): void {
    this.add({ type: "RESULT_UNDONE", resultId: getLastResult(this.platform())!.id });
  }

  state() {
    return replay(this.events, crapsModule, DEFAULT_CRAPS_RULES);
  }

  platform(): PlatformState {
    return this.state().platform;
  }

  /** Whose dice they are, as the screens show it. */
  hand() {
    const { module, platform } = this.state();
    return {
      shooter: platform.seriesNumber,
      name: platform.players.find((p) => p.id === module.currentShooterId)?.name,
      point: module.point,
      rolls: module.shooter.rolls.map((r) => r.total),
      results: platform.currentSeriesResults.length,
      shooters: module.table.shooters,
    };
  }

  money(): { balance: number; onTable: number } {
    const platform = this.platform();
    return { balance: getBankroll(platform, "p1"), onTable: getChipsOnFelt(platform) };
  }
}

describe("bets that are decided leave the table", () => {
  it("a pass line that has been paid doesn't play again", () => {
    const table = new Table();
    table.bet("pass");
    table.play(3, 3);
    expect(table.money()).toEqual({ balance: 900, onTable: 100 });
    table.play(2, 4);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
    table.play(3, 4);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
  });

  it("a pass line that has lost doesn't play again", () => {
    const table = new Table();
    table.bet("pass");
    table.play(3, 3);
    table.play(3, 4);
    expect(table.money()).toEqual({ balance: 900, onTable: 0 });
    table.play(5, 6);
    expect(table.money()).toEqual({ balance: 900, onTable: 0 });
  });

  it("a paid bet can't be taken back as well", () => {
    const table = new Table();
    const pass = table.bet("pass");
    table.play(3, 4);
    table.add({ type: "BET_REMOVED", betId: pass });
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
  });

  // SPEC-CRAPS §13.1: Press adds the winnings to the place bet after a win, so it is still up.
  it("a place bet is paid its winnings and stays up until a seven", () => {
    const table = new Table();
    table.play(4, 4);
    table.bet("place", { kind: "point", value: 6 });
    table.play(3, 3);
    expect(table.money()).toEqual({ balance: 900 + 116, onTable: 100 });
    table.play(2, 4);
    expect(table.money()).toEqual({ balance: 900 + 232, onTable: 100 });
    table.play(3, 4);
    expect(table.money()).toEqual({ balance: 900 + 232, onTable: 0 });
  });

  it("a place bet that has won can be taken down for its stake", () => {
    const table = new Table();
    table.play(4, 4);
    const place = table.bet("place", { kind: "point", value: 6 });
    table.play(3, 3);
    table.add({ type: "BET_REMOVED", betId: place });
    expect(table.money()).toEqual({ balance: 1000 + 116, onTable: 0 });
  });

  it("pays out exactly what the rolls say, whatever is bet and corrected", () => {
    const LINE_BETS = ["pass", "dont_pass", "come", "dont_come", "field", "ats_small"];
    for (let game = 0; game < 150; game++) {
      const rng = createSeededRng(new Uint8Array(32).fill(game));
      const pick = <T>(from: readonly T[]): T => from[rng.next(from.length)]!;
      const die = () => 1 + rng.next(6);

      const table = new Table();
      const rolls: string[] = [];
      for (let i = 0; i < 12; i++) {
        table.bet(pick(LINE_BETS));
        if (rng.next(2) === 0) {
          table.bet("place", { kind: "point", value: pick([4, 5, 6, 8, 9, 10] as const) });
        }
        if (rng.next(3) === 0) {
          table.bet("hard", { kind: "point", value: pick([4, 6, 8, 10] as const) });
        }
        rolls.push(table.play(die(), die()));
        const correction = rng.next(6);
        if (correction === 0) table.edit(pick(rolls), die(), die());
        if (correction === 1) table.add({ type: "RESULT_DELETED", resultId: pick(rolls) });
        const last = getLastResult(table.platform());
        if (correction === 2 && last && canUndoResult(table.platform(), last.id).ok) {
          table.undo();
          rolls.splice(rolls.indexOf(last.id), 1, table.roll(die(), die()));
        }
      }

      const platform = table.platform();
      const decided = new Set<string>();
      let won = 0;
      for (const [roundId, settlements] of Object.entries(platform.settlements)) {
        for (const s of settlements) {
          won += s.returned;
          if (ridesOn(s)) continue;
          const bet = platform.bets.find((b) => b.id === s.betId)!;
          won -= bet.amount;
          expect(decided.has(bet.id), `${bet.id} decided twice in game ${game}`).toBe(false);
          decided.add(bet.id);
          expect(bet.roundId).toBe(roundId);
          expect(isBetOnFelt(platform, bet)).toBe(false);
        }
      }
      const chips = getChipsInPlay(platform);
      expect(chips.inBankrolls + chips.onFelt, `game ${game}`).toBe(chips.issued + won);
    }
  });
});

describe("a corrected roll", () => {
  it("puts a Come bet back in the Come box when its roll is undone", () => {
    const table = new Table();
    table.play(3, 3);
    const come = table.bet("come");
    const wrong = table.roll(2, 3);
    table.add({ type: "RESULT_UNDONE", resultId: wrong });
    table.play(4, 4);
    const bet = table.platform().bets.find((b) => b.id === come);
    expect(bet?.target).toEqual({ kind: "point", value: 8 });
  });

  it("pays the pass line when a seven is edited to the point", () => {
    const table = new Table();
    table.bet("pass");
    table.play(3, 3);
    const wrong = table.play(3, 4);
    expect(table.money().balance).toBe(900);
    table.edit(wrong, 2, 4);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
  });

  it("collects the pass line when the point is edited to a seven", () => {
    const table = new Table();
    table.bet("pass");
    table.play(3, 3);
    const wrong = table.play(2, 4);
    expect(table.money().balance).toBe(1100);
    table.edit(wrong, 3, 4);
    expect(table.money()).toEqual({ balance: 900, onTable: 0 });
  });

  it("settles the rolls after an edited one again", () => {
    const table = new Table();
    table.bet("pass");
    const comeOut = table.play(3, 3);
    table.play(4, 4);
    expect(table.money()).toEqual({ balance: 900, onTable: 100 });
    // The point was 8 all along, so the second roll made it.
    table.edit(comeOut, 5, 3);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
  });

  it("keeps what was added to a place bet when a later roll is deleted", () => {
    const table = new Table();
    table.play(4, 4);
    const place = table.bet("place", { kind: "point", value: 6 });
    table.play(3, 3);
    // Press: the 116 won goes on the bet.
    table.add({ type: "BET_UPDATED", betId: place, patch: { amount: STAKE + 116 } });
    const never = table.play(2, 3);
    table.add({ type: "RESULT_DELETED", resultId: never });
    expect(table.money()).toEqual({ balance: 900, onTable: 216 });
  });

  it("gives back the one-roll bets of a deleted roll and leaves the pass line up", () => {
    const table = new Table();
    table.bet("pass");
    table.play(3, 3);
    table.bet("field");
    const never = table.play(3, 4);
    expect(table.money()).toEqual({ balance: 800, onTable: 0 });

    table.add({ type: "RESULT_DELETED", resultId: never });
    expect(table.money()).toEqual({ balance: 900, onTable: 100 });
    table.play(2, 4);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
  });
});

// SPEC-CRAPS §5.3 and §12: a seven-out and the new shooter it starts are one action.
describe("a seven-out recorded by mistake", () => {
  /** Ana has 100 on the pass line, the point is 8, and the dealer has recorded a 7. */
  function mistake() {
    const table = new Table(["Ben"]);
    table.bet("pass");
    table.play(4, 4);
    const wrong = table.roll(3, 4);
    expect(table.hand()).toMatchObject({ shooter: 2, name: "Ben", point: null, rolls: [] });
    expect(table.money()).toEqual({ balance: 900, onTable: 0 });
    return { table, wrong };
  }
  const HAND_ON_EIGHT = { shooter: 1, name: "Ana", point: 8, rolls: [8], results: 1, shooters: 1 };

  it("is undone together with the new shooter", () => {
    const { table } = mistake();
    table.undo();
    expect(table.hand()).toEqual(HAND_ON_EIGHT);
    expect(table.money()).toEqual({ balance: 900, onTable: 100 });
    table.roll(6, 2);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
    expect(table.hand()).toMatchObject({ shooter: 1, name: "Ana", rolls: [8, 8] });
  });

  it("is undone after the next round has opened, and the pass line plays that round", () => {
    const { table } = mistake();
    table.open();
    table.undo();
    expect(table.hand()).toEqual(HAND_ON_EIGHT);
    // It was a 5: nothing is decided, and the round that is open already is the next one.
    table.roll(2, 3);
    expect(table.money()).toEqual({ balance: 900, onTable: 100 });
    table.roll(6, 2);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
  });

  it("is undone after the rolls that followed it", () => {
    const { table } = mistake();
    table.open();
    table.play(5, 6);
    table.undo();
    table.undo();
    expect(table.hand()).toEqual(HAND_ON_EIGHT);
  });

  it("is edited, and the rolls after it belong to the same shooter", () => {
    const { table, wrong } = mistake();
    table.open();
    table.play(5, 6);
    table.edit(wrong, 2, 3);
    expect(table.hand()).toMatchObject({ shooter: 1, name: "Ana", point: 8, rolls: [8, 5, 11] });
    expect(table.money()).toEqual({ balance: 900, onTable: 100 });
    table.play(6, 2);
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
    // Edited back: Ana sevened out after all, and the rolls after it were Ben's.
    table.edit(wrong, 3, 4);
    expect(table.hand()).toMatchObject({ shooter: 2, name: "Ben", point: 8, rolls: [11, 8] });
    expect(table.money()).toEqual({ balance: 900, onTable: 0 });
  });

  it("is deleted, and the point is still on", () => {
    const { table, wrong } = mistake();
    table.open();
    table.add({ type: "RESULT_DELETED", resultId: wrong });
    expect(table.hand()).toEqual(HAND_ON_EIGHT);
    expect(table.money()).toEqual({ balance: 900, onTable: 100 });
  });

  it("was a natural all along when the roll before it is edited", () => {
    const table = new Table(["Ben"]);
    table.bet("pass");
    const comeOut = table.play(4, 4);
    table.play(3, 4);
    // It was 11, not 8: the pass line had won, and the 7 was a new come-out.
    table.edit(comeOut, 5, 6);
    expect(table.hand()).toMatchObject({ shooter: 1, name: "Ana", point: null, rolls: [11, 7] });
    expect(table.money()).toEqual({ balance: 1100, onTable: 0 });
  });

  it("leaves a seven-out that did happen, and its new shooter, alone", () => {
    const { table } = mistake();
    table.open();
    table.play(3, 3);
    table.undo();
    expect(table.hand()).toMatchObject({ shooter: 2, name: "Ben", point: null, rolls: [] });
  });
});

it("a roll edited to a seven-out passes the dice", () => {
  const table = new Table(["Ben"]);
  table.bet("pass");
  table.play(4, 4);
  const wrong = table.play(2, 3);
  table.play(5, 6);
  table.edit(wrong, 3, 4);
  expect(table.hand()).toEqual({
    shooter: 2,
    name: "Ben",
    point: null,
    rolls: [11],
    results: 1,
    shooters: 2,
  });
  expect(table.money()).toEqual({ balance: 900, onTable: 0 });
});
