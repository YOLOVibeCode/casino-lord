import { describe, expect, it } from "vitest";
import { blackjackModule } from "./module.js";
import { initialState } from "./state.js";
import { reduce } from "./reducer.js";
import { createDeterministicRng } from "./virtual.js";
import { DEFAULT_BLACKJACK_RULES } from "./rules.js";
import type { TableEvent } from "@casino-lord/core";
import type { HandInput } from "./types.js";

function applyEvents(
  events: Omit<TableEvent, "seq" | "at">[],
  start = initialState(),
): ReturnType<typeof reduce> {
  let state = start;
  events.forEach((e, i) => {
    state = reduce(
      state,
      { ...e, seq: i + 1, at: `2026-01-01T00:00:${i}.000Z` } as TableEvent,
      DEFAULT_BLACKJACK_RULES,
    );
  });
  return state;
}

describe("virtual play", () => {
  const virtual = blackjackModule.virtual!;

  it("fixed seed produces identical deal sequence", () => {
    const rng1 = createDeterministicRng(42);
    const rng2 = createDeterministicRng(42);
    const state = initialState();

    const run = (rng: typeof rng1) => {
      const events: Omit<TableEvent, "seq" | "at">[] = [];
      let s = state;
      let step = virtual.step({ state: s, rules: DEFAULT_BLACKJACK_RULES, rng, trigger: "deal" });
      events.push(...step.events);
      s = applyEvents(step.events, s);
      while (step.awaiting !== "none" && events.length < 20) {
        step = virtual.step({
          state: s,
          rules: DEFAULT_BLACKJACK_RULES,
          rng,
          trigger: "deal",
          ...(step.awaiting === "action" ? { action: { playerId: "p1", action: "stand" } } : {}),
        });
        events.push(...step.events);
        s = applyEvents(step.events, s);
      }
      return events;
    };

    expect(JSON.stringify(run(rng1))).toBe(JSON.stringify(run(rng2)));
  });

  it("peek deals hole card before player turns", () => {
    const rules = { ...DEFAULT_BLACKJACK_RULES, peek: true };
    const rng = createDeterministicRng(7);
    let state = initialState(rules);
    let step = virtual.step({ state, rules, rng, trigger: "deal" });
    state = applyEvents(step.events, state);
    step = virtual.step({ state, rules, rng, trigger: "deal" });
    state = applyEvents(step.events, state);
    expect(state.liveInput.dealer.length).toBeGreaterThanOrEqual(2);
  });

  it("ENHC delays hole card until dealer phase", () => {
    const rules = { ...DEFAULT_BLACKJACK_RULES, peek: false };
    const rng = createDeterministicRng(7);
    let state = initialState(rules);
    let step = virtual.step({ state, rules, rng, trigger: "deal" });
    state = applyEvents(step.events, state);
    step = virtual.step({ state, rules, rng, trigger: "deal" });
    state = applyEvents(step.events, state);
    expect(state.liveInput.virtual?.holeDealt).toBe(false);
  });

  it("leaves the state it was given unchanged", () => {
    const rng = createDeterministicRng(2);
    let state = initialState();
    for (let i = 0; i < 4; i++) {
      const before = JSON.stringify(state);
      const step = virtual.step({
        state,
        rules: DEFAULT_BLACKJACK_RULES,
        rng,
        trigger: "deal",
        ...(i === 2 ? { action: { playerId: "p1", action: "stand" as const } } : {}),
      });
      expect(JSON.stringify(state)).toBe(before);
      state = applyEvents(step.events, state);
    }
  });

  it("restarts the action timer when a split moves on to the second hand", () => {
    const hand = (ranks: ["8" | "9", "2" | "3"]): HandInput => ({
      cards: [
        { rank: ranks[0], suit: "S" },
        { rank: ranks[1], suit: "H" },
      ],
      doubled: false,
      fromSplit: true,
      surrendered: false,
      outcome: null,
    });
    const first = applyEvents([
      {
        type: "LIVE_INPUT",
        source: "system",
        payload: {
          dealer: [
            { rank: "6", suit: "D" },
            { rank: "K", suit: "C" },
          ],
          seats: { 1: [hand(["8", "2"]), hand(["8", "3"])] },
          virtual: {
            shoe: [],
            shoeIndex: 0,
            phase: "player",
            activeSeats: [1],
            currentSeat: 1,
            currentHandIndex: 0,
            holeDealt: true,
            dealRound: 2,
            completedHands: [],
          },
        },
      } as Omit<TableEvent, "seq" | "at">,
    ]);
    const startedAt = first.liveInput.virtual?.turnStartedAt;
    expect(startedAt).toBe("2026-01-01T00:00:0.000Z");

    const step = virtual.step({
      state: first,
      rules: DEFAULT_BLACKJACK_RULES,
      rng: createDeterministicRng(1),
      trigger: "deal",
      action: { playerId: "p1", action: "stand" },
    });
    let next = first;
    for (const event of step.events) {
      next = reduce(
        next,
        { ...event, seq: 2, at: "2026-01-01T00:00:20.000Z" } as TableEvent,
        DEFAULT_BLACKJACK_RULES,
      );
    }
    expect(next.liveInput.virtual?.currentHandIndex).toBe(1);
    expect(next.liveInput.virtual?.turnStartedAt).toBe("2026-01-01T00:00:20.000Z");
  });
});

describe("virtual deal to the seated players (SPEC-BLACKJACK §13.4)", () => {
  const virtual = blackjackModule.virtual!;
  const rules = { ...DEFAULT_BLACKJACK_RULES, peek: true };
  const seated = [
    { seat: 2, playerId: "ana" },
    { seat: 5, playerId: "ben" },
  ];

  /** Deal until the first player's turn (or the round ends on a dealer blackjack). */
  function dealToTurn(seed: number, who = seated) {
    const rng = createDeterministicRng(seed);
    let state = initialState(rules);
    let step = virtual.step({ state, rules, rng, trigger: "deal", seated: who });
    state = applyEvents(step.events, state);
    for (let i = 0; i < 6 && step.awaiting === "trigger"; i++) {
      step = virtual.step({ state, rules, rng, trigger: "deal", seated: who });
      state = applyEvents(step.events, state);
    }
    return { state, step, rng };
  }

  it("deals every seated seat in table order: card 1 each, dealer up, card 2 each, hole", () => {
    const { state } = dealToTurn(3);
    const live = state.liveInput;
    const shoe = live.virtual!.shoe;
    expect(Object.keys(live.seats).sort()).toEqual(["2", "5"]);
    expect(live.virtual!.activeSeats).toEqual([2, 5]);
    expect(live.seats[2]![0]!.cards.slice(0, 2)).toEqual([shoe[0], shoe[3]]);
    expect(live.seats[5]![0]!.cards.slice(0, 2)).toEqual([shoe[1], shoe[4]]);
    expect(live.dealer.slice(0, 2)).toEqual([shoe[2], shoe[5]]);
  });

  it("names the player whose seat is up, then the next one", () => {
    let seed = 1;
    let dealt = dealToTurn(seed);
    // Find a deal where both players get a turn (no blackjacks), so the turn passes on.
    while (
      (dealt.step.awaiting !== "action" || dealt.state.liveInput.virtual?.currentSeat !== 2) &&
      seed < 50
    ) {
      seed += 1;
      dealt = dealToTurn(seed);
    }
    let { state } = dealt;
    expect(blackjackModule.turn!(state)?.playerId).toBe("ana");

    const stood = virtual.step({
      state,
      rules,
      rng: dealt.rng,
      trigger: "deal",
      seated,
      action: { playerId: "ana", action: "stand" },
    });
    state = applyEvents(stood.events, state);
    if (state.liveInput.virtual?.currentSeat === 5) {
      expect(blackjackModule.turn!(state)?.playerId).toBe("ben");
    } else {
      // Ben was dealt a blackjack, so the dealer plays next and nobody is named.
      expect(blackjackModule.turn!(state)?.playerId ?? null).toBeNull();
    }
  });

  it("deals seat 1 alone at a table where nobody is seated", () => {
    expect(dealToTurn(3, []).state.liveInput.virtual!.activeSeats).toEqual([1]);
    const rng = createDeterministicRng(3);
    const step = virtual.step({ state: initialState(rules), rules, rng, trigger: "deal" });
    expect(applyEvents(step.events, initialState(rules)).liveInput.virtual!.activeSeats).toEqual([
      1,
    ]);
  });

  it("ignores a seat the table does not have", () => {
    const small = { ...rules, seats: 5 };
    const rng = createDeterministicRng(3);
    const step = virtual.step({
      state: initialState(small),
      rules: small,
      rng,
      trigger: "deal",
      seated: [
        { seat: 4, playerId: "ana" },
        { seat: 7, playerId: "ben" },
      ],
    });
    expect(applyEvents(step.events, initialState(small)).liveInput.virtual!.activeSeats).toEqual([
      4,
    ]);
  });

  it("draws the same shoe whoever sits down", () => {
    const shoeFor = (who: typeof seated) => {
      const rng = createDeterministicRng(9);
      const step = virtual.step({
        state: initialState(rules),
        rules,
        rng,
        trigger: "deal",
        seated: who,
      });
      return applyEvents(step.events, initialState(rules)).liveInput.virtual!.shoe;
    };
    expect(shoeFor(seated)).toEqual(shoeFor([]));
  });
});
