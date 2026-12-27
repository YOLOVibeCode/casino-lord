/**
 * @vitest-environment jsdom
 */
import type { Emit, PlacedBet, Player, TableEvent, TableMeta } from "@casino-lord/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BlackjackBetTarget } from "../bet-target.js";
import { blackjackConfirm } from "../confirm.js";
import { reduce } from "../reducer.js";
import { DEFAULT_BLACKJACK_RULES } from "../rules.js";
import { initialState } from "../state.js";
import type { BlackjackResult, Card } from "../types.js";
import { DealerView } from "./DealerView.js";

const TABLE: TableMeta = {
  code: "TEST01",
  game: "blackjack",
  seriesNumber: 1,
  resultIndex: 0,
  participation: { playerMode: "off", bank: "none", outcomeSource: "physical" },
  playerCount: 0,
};

function c(rank: Card["rank"], suit: Card["suit"] = "S"): Card {
  return { rank, suit };
}

function renderDealer(
  emit: Emit,
  rules = DEFAULT_BLACKJACK_RULES,
  state = initialState(rules),
  extra: { events?: TableEvent[]; players?: Player[] } = {},
) {
  return render(
    <DealerView
      state={state}
      rules={rules}
      table={TABLE}
      emit={emit}
      record={vi.fn()}
      events={extra.events ?? []}
      players={extra.players ?? []}
    />,
  );
}

/** The chips act on press and release; a click event alone does nothing. */
function tapChip(id: string): void {
  const chip = screen.getByTestId(`outcome-chip-${id}`);
  fireEvent.pointerDown(chip, { pointerId: 1 });
  fireEvent.pointerUp(chip, { pointerId: 1 });
}

const SEATED_PLAYER: Player = {
  id: "p1",
  name: "Ana",
  color: "#f00",
  status: "active",
  joinedAt: "2026-01-01T00:00:00.000Z",
  seat: 3,
};

afterEach(() => cleanup());

describe("DealerView", () => {
  it("shows blocking dealer error banner and override enables confirm with dealerError", () => {
    const emit = vi.fn();
    const rules = { ...DEFAULT_BLACKJACK_RULES, entryDepth: "full" as const };
    let state = initialState(rules);

    const live = {
      dealer: [c("10"), c("7"), c("2")],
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
      },
    };

    state = reduce(
      state,
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "LIVE_INPUT",
        payload: live,
        source: "dealer",
      },
      rules,
    );

    const { rerender } = renderDealer(emit, rules, state);

    expect(screen.getByTestId("dealer-error-banner")).toBeTruthy();
    expect(blackjackConfirm(state, rules)?.enabled).toBe(false);

    act(() => {
      fireEvent.click(screen.getByTestId("dealer-error-override"));
    });

    const lastCall = emit.mock.calls.at(-1)?.[0];
    expect(lastCall?.type).toBe("LIVE_INPUT");
    expect(lastCall?.payload.recordDespiteDealerError).toBe(true);

    state = reduce(
      state,
      {
        seq: 2,
        at: "2026-01-01T00:00:02.000Z",
        type: "LIVE_INPUT",
        payload: { ...live, recordDespiteDealerError: true },
        source: "dealer",
      },
      rules,
    );

    rerender(<DealerView state={state} rules={rules} table={TABLE} emit={emit} record={vi.fn()} />);

    const confirm = blackjackConfirm(state, rules);
    expect(confirm?.enabled).toBe(true);
    expect(confirm?.result?.dealerError).toBe(true);
    expect(screen.queryByTestId("dealer-error-banner")).toBeNull();
  });

  it("splits a pair into two hands on the active seat", () => {
    const emit = vi.fn();
    const rules = { ...DEFAULT_BLACKJACK_RULES, entryDepth: "full" as const };
    const live = {
      dealer: [c("10")],
      seats: {
        1: [
          {
            cards: [c("8"), c("8")],
            doubled: false,
            fromSplit: false,
            surrendered: false,
            outcome: null,
          },
        ],
      },
    };
    let state = reduce(
      initialState(rules),
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "LIVE_INPUT",
        payload: live,
        source: "dealer",
      },
      rules,
    );

    renderDealer(emit, rules, state);

    act(() => {
      fireEvent.click(screen.getByTestId("action-split"));
    });

    const payload = emit.mock.calls.at(-1)?.[0]?.payload;
    expect(payload.seats[1]).toHaveLength(2);
    expect(payload.seats[1][0].cards).toHaveLength(1);
    expect(payload.seats[1][1].cards).toHaveLength(1);
    expect(payload.seats[1][1].fromSplit).toBe(true);
  });

  it("shows physical intent badge on the active seat tab", () => {
    const emit = vi.fn();
    const rules = DEFAULT_BLACKJACK_RULES;
    const state = initialState(rules);
    const events: TableEvent[] = [
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "PLAYER_ACTION",
        playerId: "p1",
        action: "hit",
        intent: true,
      },
    ];

    renderDealer(emit, rules, state, { events, players: [SEATED_PLAYER] });

    act(() => {
      fireEvent.click(screen.getByTestId("seat-tab-3"));
    });

    expect(screen.getByTestId("seat-intent-3").textContent).toBe("HIT");
  });

  it("clears intent badge after LIVE_INPUT adds a card to the seat", () => {
    const emit = vi.fn();
    const rules = DEFAULT_BLACKJACK_RULES;
    let state = initialState(rules);
    const events: TableEvent[] = [
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "PLAYER_ACTION",
        playerId: "p1",
        action: "hit",
        intent: true,
      },
      {
        seq: 2,
        at: "2026-01-01T00:00:02.000Z",
        type: "LIVE_INPUT",
        payload: {
          dealer: [],
          seats: {
            3: [
              {
                cards: [c("9")],
                doubled: false,
                fromSplit: false,
                surrendered: false,
                outcome: null,
              },
            ],
          },
        },
        source: "dealer",
      },
    ];

    state = reduce(state, events[1]!, rules);

    renderDealer(emit, rules, state, { events, players: [SEATED_PLAYER] });

    act(() => {
      fireEvent.click(screen.getByTestId("seat-tab-3"));
    });

    expect(screen.queryByTestId("seat-intent-3")).toBeNull();
  });

  it("hides intent badge when dealer moves to another seat tab", () => {
    const emit = vi.fn();
    const rules = DEFAULT_BLACKJACK_RULES;
    const state = initialState(rules);
    const events: TableEvent[] = [
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "PLAYER_ACTION",
        playerId: "p1",
        action: "stand",
        intent: true,
      },
    ];

    renderDealer(emit, rules, state, { events, players: [SEATED_PLAYER] });

    act(() => {
      fireEvent.click(screen.getByTestId("seat-tab-3"));
    });
    expect(screen.getByTestId("seat-intent-3")).toBeTruthy();

    act(() => {
      fireEvent.click(screen.getByTestId("seat-tab-2"));
    });
    expect(screen.queryByTestId("seat-intent-3")).toBeNull();
  });

  it("asks for each seat's result instead of a dealer total when players have bets", () => {
    const record = vi.fn();
    const rules = DEFAULT_BLACKJACK_RULES;
    const bet = (seat: 1 | 4): PlacedBet<BlackjackBetTarget> => ({
      id: `b${seat}`,
      playerId: `p${seat}`,
      roundId: "r1",
      type: "main",
      target: { seat },
      amount: 100,
      declared: false,
      working: false,
      placedAt: "2026-01-01T00:00:00.000Z",
      originRoundId: "r1",
    });
    const view = (roundBets: PlacedBet<BlackjackBetTarget>[]) => (
      <DealerView
        state={initialState(rules)}
        rules={rules}
        table={TABLE}
        emit={vi.fn()}
        record={record}
        roundBets={roundBets}
      />
    );

    const { rerender } = render(view([bet(4), bet(1)]));
    tapChip("BUST");
    expect(record).not.toHaveBeenCalled();
    expect(screen.getByTestId("quick-entry-note").textContent).toContain("Bets on seat 1, 4.");

    rerender(view([]));
    expect(screen.queryByTestId("quick-entry-note")).toBeNull();
    tapChip("BUST");
    expect(record).toHaveBeenCalledTimes(1);
  });

  it("does not record quick dealer entry when seat detail is present", () => {
    const emit = vi.fn();
    const record = vi.fn();
    const rules = DEFAULT_BLACKJACK_RULES;
    const live = {
      dealer: [],
      seats: {
        1: [
          {
            cards: [],
            doubled: false,
            fromSplit: false,
            surrendered: false,
            outcome: "win" as const,
          },
        ],
      },
    };
    const state = reduce(
      initialState(rules),
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "LIVE_INPUT",
        payload: live,
        source: "dealer",
      },
      rules,
    );

    render(<DealerView state={state} rules={rules} table={TABLE} emit={emit} record={record} />);

    act(() => {
      tapChip("BUST");
    });

    expect(record).not.toHaveBeenCalled();
  });

  it("highlights dealer hole slot as next after up card is entered", () => {
    const emit = vi.fn();
    const rules = DEFAULT_BLACKJACK_RULES;
    const live = { dealer: [c("7")], seats: {} };
    const state = reduce(
      initialState(rules),
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "LIVE_INPUT",
        payload: live,
        source: "dealer",
      },
      rules,
    );

    renderDealer(emit, rules, state);

    const holeSlot = screen.getByTestId("dealer-slot-1");
    expect(holeSlot.className).toContain("dealer-view__slot--next");
    expect(holeSlot.getAttribute("aria-label")).toContain("next");
    expect(screen.getByTestId("round-hint").textContent).toContain("hole card");
  });

  it("renders spec seat outcome chip labels and keyboard hints", () => {
    const emit = vi.fn();
    renderDealer(emit);

    expect(screen.getByTestId("outcome-chip-win").textContent).toBe("WIN");
    expect(screen.getByTestId("outcome-chip-lose").textContent).toBe("LOSE");
    expect(screen.getByTestId("outcome-chip-push").textContent).toBe("PUSH");
    expect(screen.getByTestId("outcome-chip-blackjack").textContent).toBe("BJ");
    expect(screen.getByTestId("outcome-chip-bust").textContent).toBe("BUST");
    expect(screen.getByTestId("outcome-chip-surrender").textContent).toBe("SURR");

    expect(screen.getByTestId("outcome-chip-win").getAttribute("title")).toBe("W");
    expect(screen.getByTestId("outcome-chip-lose").getAttribute("title")).toBe("L");
    expect(screen.getByTestId("outcome-chip-push").getAttribute("title")).toBe("P");
    expect(screen.getByTestId("outcome-chip-blackjack").getAttribute("title")).toBe("J");
    expect(screen.getByTestId("outcome-chip-bust").getAttribute("title")).toBe("B");
    expect(screen.getByTestId("outcome-chip-surrender").getAttribute("title")).toBe("R");
  });

  it("does not show intent badges on virtual tables", () => {
    const emit = vi.fn();
    const rules = DEFAULT_BLACKJACK_RULES;
    let state = initialState(rules);
    const live = {
      dealer: [c("7")],
      seats: {
        3: [
          {
            cards: [c("9"), c("7")],
            doubled: false,
            fromSplit: false,
            surrendered: false,
            outcome: null,
          },
        ],
      },
      virtual: {
        shoe: [],
        shoeIndex: 0,
        phase: "player" as const,
        activeSeats: [3 as const],
        currentSeat: 3 as const,
        currentHandIndex: 0,
        holeDealt: true,
        dealRound: 2,
        completedHands: [],
      },
    };
    state = reduce(
      state,
      {
        seq: 1,
        at: "2026-01-01T00:00:01.000Z",
        type: "LIVE_INPUT",
        payload: live,
        source: "dealer",
      },
      rules,
    );
    const events: TableEvent[] = [
      {
        seq: 2,
        at: "2026-01-01T00:00:02.000Z",
        type: "PLAYER_ACTION",
        playerId: "p1",
        action: "hit",
        intent: true,
      },
    ];

    renderDealer(emit, rules, state, { events, players: [SEATED_PLAYER] });

    act(() => {
      fireEvent.click(screen.getByTestId("seat-tab-3"));
    });

    expect(screen.queryByTestId("seat-intent-3")).toBeNull();
  });

  describe("after a recorded round, with auto-advance on", () => {
    const rules = DEFAULT_BLACKJACK_RULES;
    const carded: BlackjackResult = {
      dealer: { cards: [c("10"), c("7")], total: 17, bust: false, blackjack: false },
      seats: {},
      depth: "outcomes",
      dealerError: false,
    };
    const quick: BlackjackResult = {
      dealer: { cards: [], total: 20, bust: false, blackjack: false },
      seats: {},
      depth: "quick",
      dealerError: false,
    };

    async function pickerAfterRound(result: BlackjackResult, table: TableMeta) {
      let state = initialState(rules);
      const view = (s: typeof state) => (
        <DealerView state={s} rules={rules} table={table} emit={vi.fn()} record={vi.fn()} />
      );
      const { rerender } = render(view(state));
      state = reduce(
        state,
        {
          seq: 1,
          at: "2026-01-01T00:00:01.000Z",
          type: "RESULT_RECORDED",
          result: {
            id: "r1",
            index: 0,
            recordedAt: "2026-01-01T00:00:01.000Z",
            quick: result.depth === "quick",
            source: "physical",
            by: "dealer",
            data: result,
          },
        },
        rules,
      );
      rerender(view(state));
      await act(() => new Promise((r) => setTimeout(r, 20)));
      return screen.queryByTestId("card-picker");
    }

    it("opens the picker for the next up card after a round entered with cards", async () => {
      expect(await pickerAfterRound(carded, TABLE)).not.toBeNull();
    });

    it("leaves it closed after a quick-entry round", async () => {
      expect(await pickerAfterRound(quick, TABLE)).toBeNull();
    });

    it("leaves it closed where players bet, so the betting controls stay free", async () => {
      const playersTable: TableMeta = {
        ...TABLE,
        participation: { ...TABLE.participation, playerMode: "on" },
      };
      expect(await pickerAfterRound(carded, playersTable)).toBeNull();
    });
  });
});
