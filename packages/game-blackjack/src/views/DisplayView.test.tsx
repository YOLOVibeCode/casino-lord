/**
 * @vitest-environment jsdom
 */
import type { TableEvent } from "@casino-lord/core";
import { cleanup, render, screen, within } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { reduce } from "../reducer.js";
import { DEFAULT_BLACKJACK_RULES, type BlackjackRules } from "../rules.js";
import { initialState, type BlackjackState } from "../state.js";
import type { Card } from "../types.js";
import { blackjackVirtualStep, createDeterministicRng } from "../virtual.js";
import { cardLabel, outcomeDisplayLabel } from "./card-display.js";
import { DisplayView } from "./DisplayView.js";
import { TABLE_META, stateWithLiveInput } from "./test-helpers.js";

const EMPTY_BETS = { round: null, summaries: [], openBets: [] };

function c(rank: Card["rank"], suit: Card["suit"] = "S"): Card {
  return { rank, suit };
}

afterEach(() => cleanup());

describe("DisplayView", () => {
  it("shows WIN for both seats when dealer busts in full depth", () => {
    const rules = { ...DEFAULT_BLACKJACK_RULES, entryDepth: "full" as const };
    const state = stateWithLiveInput(
      {
        dealer: [c("10"), c("6"), c("8")],
        seats: {
          1: [
            {
              cards: [c("10"), c("9")],
              doubled: false,
              fromSplit: false,
              surrendered: false,
              outcome: null,
            },
          ],
          2: [
            {
              cards: [c("9"), c("8")],
              doubled: false,
              fromSplit: false,
              surrendered: false,
              outcome: null,
            },
          ],
        },
      },
      rules,
    );

    render(
      <DisplayView
        state={state}
        rules={rules}
        table={TABLE_META}
        bets={EMPTY_BETS}
        layout={{ id: "classic", label: "Classic", aspect: "16:9" }}
      />,
    );

    expect(screen.getByTestId("seat-1-outcome-0").textContent).toBe("WIN");
    expect(screen.getByTestId("seat-2-outcome-0").textContent).toBe("WIN");
  });

  it("switches layout modifiers across four layouts", () => {
    const state = stateWithLiveInput({ dealer: [], seats: {} });
    for (const layoutId of ["classic", "dealer-focus", "stats-focus", "portrait"] as const) {
      const { unmount } = render(
        <DisplayView
          state={state}
          rules={DEFAULT_BLACKJACK_RULES}
          table={TABLE_META}
          bets={EMPTY_BETS}
          layout={{
            id: layoutId,
            label: layoutId,
            aspect: layoutId === "portrait" ? "9:16" : "16:9",
          }}
        />,
      );
      const root = screen.getByTestId("display-view");
      expect(root.getAttribute("data-layout")).toBe(layoutId);
      expect(root.className).toContain(`display-view--${layoutId}`);
      expect(screen.getByTestId("dealer-hand")).toBeTruthy();
      expect(screen.getByTestId("seat-1").getAttribute("data-seat")).toBe("1");
      unmount();
    }
  });

  describe("on a virtual table (entry depth: outcomes, the default)", () => {
    const rules: BlackjackRules = DEFAULT_BLACKJACK_RULES;

    /** Every state of one virtual round, dealt from a fixed seed; the player stands. */
    function playVirtualRound(seed: number): BlackjackState[] {
      const rng = createDeterministicRng(seed);
      let state = initialState(rules);
      let seq = 0;
      let awaiting: "none" | "action" | "trigger" = "trigger";
      const states: BlackjackState[] = [];
      while (awaiting !== "none" && states.length < 20) {
        const out = blackjackVirtualStep({
          state,
          rules,
          rng,
          trigger: "deal",
          ...(awaiting === "action"
            ? { action: { playerId: "p1", action: "stand" as const } }
            : {}),
        });
        for (const event of out.events) {
          seq += 1;
          state = reduce(
            state,
            { ...event, seq, at: `2026-01-01T00:00:${seq}.000Z` } as TableEvent,
            rules,
          );
        }
        awaiting = out.awaiting;
        states.push(state);
      }
      return states;
    }

    function renderBoard(state: BlackjackState) {
      return render(
        <DisplayView
          state={state}
          rules={rules}
          table={TABLE_META}
          bets={EMPTY_BETS}
          layout={{ id: "classic", label: "Classic", aspect: "16:9" }}
        />,
      );
    }

    function cardsIn(testId: string): (string | null)[] {
      return within(screen.getByTestId(testId))
        .queryAllByRole("img")
        .map((el) => el.getAttribute("aria-label"));
    }

    it("shows the seat's cards as they are dealt, with the hole card face down", () => {
      const states = playVirtualRound(2);
      let turns = 0;
      for (const state of states.slice(0, -1)) {
        const live = state.liveInput;
        const { unmount } = renderBoard(state);
        const hand = live.seats[1]?.[0];
        if (hand && hand.cards.length > 0) {
          expect(cardsIn("seat-1-hand-0")).toEqual(hand.cards.map(cardLabel));
        }
        if (live.virtual?.phase === "player") {
          turns += 1;
          expect(cardsIn("dealer-hand")).toEqual([cardLabel(live.dealer[0]!), "Face-down card"]);
          expect(screen.getByTestId("dealer-status").textContent).toMatch(/^DEALER SHOWS \d+$/);
          expect(screen.queryByTestId("seat-1-outcome-0")).toBeNull();
        }
        unmount();
      }
      expect(turns).toBeGreaterThan(0);
    });

    it("keeps the recorded round on the board: the dealer's draws, the hand and its outcome", () => {
      // Seed 2: the dealer draws to five cards. Those draws reach the board only through
      // the recorded round, because the virtual dealer plays and records in one step.
      const states = playVirtualRound(2);
      const last = states[states.length - 1]!;
      const round = last.rounds[last.rounds.length - 1]!.data;
      expect(round.dealer.cards).toHaveLength(5);
      renderBoard(last);

      expect(screen.getByTestId("last-round-tag").textContent).toBe("LAST ROUND");
      expect(cardsIn("dealer-hand")).toEqual(round.dealer.cards.map(cardLabel));
      const hand = round.seats[1]![0]!;
      expect(cardsIn("seat-1-hand-0")).toEqual(hand.cards.map(cardLabel));
      expect(screen.getByTestId("seat-1-outcome-0").textContent).toBe(
        outcomeDisplayLabel(hand.outcome!),
      );
      expect(screen.getByTestId("dealer-status").textContent).toMatch(
        /^DEALER (BUST \d+|\d+ — stands|BLACKJACK)$/,
      );
    });

    it("clears the last round once the next one is dealt", () => {
      const first = playVirtualRound(2);
      const done = first[first.length - 1]!;
      const rng = createDeterministicRng(12);
      const out = blackjackVirtualStep({ state: done, rules, rng, trigger: "deal" });
      let state = done;
      out.events.forEach((event, i) => {
        state = reduce(
          state,
          { ...event, seq: 100 + i, at: "2026-01-01T00:01:00.000Z" } as TableEvent,
          rules,
        );
      });
      renderBoard(state);
      expect(screen.queryByTestId("last-round-tag")).toBeNull();
      expect(cardsIn("seat-1-hand-0")).toEqual(state.liveInput.seats[1]![0]!.cards.map(cardLabel));
    });
  });
});
