import type { GameModule } from "./game-module.js";
import type { Settlement } from "./betting.js";
import type { PlacedBet, ResultEnvelope } from "./data-model.js";
import type { TableEvent } from "./events.js";
import { isBetOnFelt, ridesOn } from "./betting-selectors.js";
import { isAutomaticStart } from "./events.js";
import type { PlatformState } from "./platform-state.js";
import { initialPlatformState } from "./platform-state.js";
import { mergeTableSettings } from "./merge-settings.js";

export interface PlatformReducerContext<Rules, Result, LiveInput, State, BetTarget, Action> {
  module: GameModule<Rules, Result, LiveInput, State, BetTarget, Action>;
  rules: Rules;
  moduleBefore: State;
  moduleAfter: State;
}

function roundDown(value: number): number {
  return Math.floor(value);
}

function applySettlementBankrolls(
  state: PlatformState,
  settlements: Settlement[],
  bets: PlacedBet[],
  reverse: boolean,
): PlatformState {
  const sign = reverse ? -1 : 1;
  const bankrolls = { ...state.bankrolls };
  const betById = new Map(bets.map((b) => [b.id, b]));

  for (const s of settlements) {
    const bet = betById.get(s.betId);
    if (!bet) continue;
    const playerId = bet.playerId;
    bankrolls[playerId] = (bankrolls[playerId] ?? 0) + sign * s.returned;
  }

  return { ...state, bankrolls };
}

/**
 * Moves the bets that ride on into the round that opens, as the last result left them (a Come
 * bet on its number). Until then a bet keeps the form it was settled in, so an undone result
 * finds it as it was.
 */
function carryBets(state: PlatformState, newRoundId: string): PlacedBet[] {
  const settled = new Map<string, Map<string, Settlement>>();
  for (const round of state.rounds) {
    if (round.status !== "settled") continue;
    const byBet = new Map((state.settlements[round.id] ?? []).map((s) => [s.betId, s]));
    settled.set(round.id, byBet);
  }
  return state.bets.map((b) => {
    const round = settled.get(b.roundId);
    if (!round) return b;
    const settlement = round.get(b.id);
    if (!ridesOn(settlement)) return b;
    return {
      ...(settlement?.carry ?? b),
      roundId: newRoundId,
      originRoundId: b.originRoundId || b.roundId,
    };
  });
}

/**
 * After an undo, rounds that opened later can be waiting for this one to be settled (SPEC.md
 * §13.1). It goes back before them, and the bets that ride on join the one that is next: they
 * would miss its result otherwise.
 */
function makeWayForLaterRounds(state: PlatformState, settledId: string): PlatformState {
  const settled = state.rounds.find((r) => r.id === settledId);
  if (!settled) return state;
  const isWaiting = (r: PlatformState["rounds"][number]) =>
    r.status !== "settled" && r.openedAt > settled.openedAt;
  const waiting = state.rounds.filter(isWaiting);
  const next = waiting.at(-1);
  if (!next) return state;
  const others = state.rounds.filter((r) => r !== settled && !isWaiting(r));
  return {
    ...state,
    rounds: [...others, settled, ...waiting],
    bets: carryBets(state, next.id),
  };
}

function appendSeriesResult(state: PlatformState, result: ResultEnvelope<unknown>): PlatformState {
  return {
    ...state,
    seriesNumber: Math.max(1, state.seriesNumber),
    currentSeriesResults: [...state.currentSeriesResults, result],
  };
}

function endedSeriesAfter(state: PlatformState, event: TableEvent): PlatformState["endedSeries"] {
  if (!isAutomaticStart(event)) return [];
  if (state.currentSeriesResults.length === 0) return state.endedSeries;
  return [
    ...state.endedSeries,
    { number: state.seriesNumber, results: state.currentSeriesResults },
  ];
}

function removeSeriesResult(state: PlatformState, resultId: string): PlatformState {
  return {
    ...state,
    currentSeriesResults: state.currentSeriesResults.filter((r) => r.id !== resultId),
  };
}

function replaceSeriesResult(state: PlatformState, result: ResultEnvelope<unknown>): PlatformState {
  return {
    ...state,
    currentSeriesResults: state.currentSeriesResults.map((r) => (r.id === result.id ? result : r)),
  };
}

function reverseSettlementForRound(state: PlatformState, roundId: string): PlatformState {
  const priorSettlements = state.settlements[roundId];
  if (!priorSettlements) return state;

  let next = state;
  if (state.participation.bank === "house") {
    const roundBets = state.bets.filter((b) => b.roundId === roundId);
    next = applySettlementBankrolls(next, priorSettlements, roundBets, true);
  }

  const settlements = { ...next.settlements };
  delete settlements[roundId];
  const rounds = next.rounds.map((r) => {
    if (r.id !== roundId) return r;
    const { resultId: _removed, ...rest } = r;
    return { ...rest, status: "closed" as const };
  });

  return { ...next, settlements, rounds };
}

/**
 * Puts an undone round last, so the next result settles it. The next round may have opened by
 * itself in the meantime (SPEC.md §13.1); it keeps its place and is current again after that.
 */
function makeRoundNext(state: PlatformState, roundId: string): PlatformState {
  const round = state.rounds.find((r) => r.id === roundId);
  if (!round) return state;
  return { ...state, rounds: [...state.rounds.filter((r) => r.id !== roundId), round] };
}

function settleRound<Rules, Result, LiveInput, State, BetTarget, Action>(
  state: PlatformState,
  roundId: string,
  result: ResultEnvelope<Result>,
  ctx: PlatformReducerContext<Rules, Result, LiveInput, State, BetTarget, Action>,
): PlatformState {
  const roundBets = state.bets.filter((b) => b.roundId === roundId);
  const settlements = ctx.module.settle({
    bets: roundBets as PlacedBet<BetTarget>[],
    result: result.data,
    before: ctx.moduleBefore,
    after: ctx.moduleAfter,
    rules: ctx.rules,
  });

  const rounded = settlements.map((s) => ({
    ...s,
    profit: roundDown(s.profit),
    returned: roundDown(s.returned),
  }));

  let next = { ...state, settlements: { ...state.settlements, [roundId]: rounded } };

  if (state.participation.bank === "house") {
    next = applySettlementBankrolls(next, rounded, roundBets, false);
  }

  const rounds = state.rounds.map((r) =>
    r.id === roundId ? { ...r, status: "settled" as const, resultId: result.id } : r,
  );

  return makeWayForLaterRounds({ ...next, rounds }, roundId);
}

/**
 * Ends the round of a deleted result as if its hand had never been dealt: the bets made for
 * that hand go back to the players, and bets that ride from hand to hand stay on the table.
 */
export function returnRoundBets<Rules, Result, LiveInput, State, BetTarget, Action>(
  state: PlatformState,
  roundId: string,
  module: GameModule<Rules, Result, LiveInput, State, BetTarget, Action>,
): PlatformState {
  const round = state.rounds.find((r) => r.id === roundId);
  if (!round || round.status === "settled") return state;

  const workingTypes = new Set(
    module.bets.groups.flatMap((g) =>
      g.bets.filter((b) => b.lifecycle === "working").map((b) => b.id),
    ),
  );
  const returned = state.bets.filter(
    (b) => b.roundId === roundId && b.originRoundId === roundId && !workingTypes.has(b.type),
  );

  const bankrolls = { ...state.bankrolls };
  if (state.participation.bank === "house") {
    for (const bet of returned) {
      if (bet.declared) continue;
      bankrolls[bet.playerId] = (bankrolls[bet.playerId] ?? 0) + bet.amount;
    }
  }

  const over = {
    ...state,
    bankrolls,
    bets: state.bets.filter((b) => !returned.includes(b)),
    rounds: state.rounds.map((r) => (r.id === roundId ? { ...r, status: "settled" as const } : r)),
  };
  return makeWayForLaterRounds(over, roundId);
}

export function reducePlatform<Rules, Result, LiveInput, State, BetTarget, Action>(
  state: PlatformState,
  event: TableEvent,
  ctx: PlatformReducerContext<Rules, Result, LiveInput, State, BetTarget, Action>,
): PlatformState {
  switch (event.type) {
    case "TABLE_CREATED":
      return {
        ...initialPlatformState(),
        code: "",
        game: event.game,
        participation: event.participation,
        settings: event.settings,
      };

    case "SETTINGS_CHANGED":
      return {
        ...state,
        settings: mergeTableSettings(state.settings, event.patch),
      };

    case "PARTICIPATION_CHANGED":
      return { ...state, participation: event.participation };

    case "SERIES_STARTED":
      return {
        ...state,
        currentSeriesId: event.seriesId,
        currentSeriesCommit: event.commit ?? null,
        currentSeriesSeed: null,
        currentSeriesResults: [],
        seriesNumber: state.seriesNumber + 1,
        endedSeries: endedSeriesAfter(state, event),
      };

    case "PLAYER_JOINED": {
      const players = [...state.players, event.player];
      const bankrolls = { ...state.bankrolls };
      if (!(event.player.id in bankrolls)) {
        bankrolls[event.player.id] = 0;
      }
      return { ...state, players, bankrolls };
    }

    case "PLAYER_UPDATED": {
      const players = state.players.map((p) =>
        p.id === event.playerId ? { ...p, ...event.patch } : p,
      );
      return { ...state, players };
    }

    case "PLAYER_REMOVED": {
      const players = state.players.map((p) =>
        p.id === event.playerId ? { ...p, status: "removed" as const } : p,
      );
      return { ...state, players };
    }

    case "BANK_ISSUED": {
      const bankrolls = { ...state.bankrolls };
      bankrolls[event.playerId] = (bankrolls[event.playerId] ?? 0) + event.amount;
      return {
        ...state,
        bankrolls,
        chipsIssuedTotal: state.chipsIssuedTotal + event.amount,
      };
    }

    case "BANK_ADJUSTED": {
      const bankrolls = { ...state.bankrolls };
      bankrolls[event.playerId] = (bankrolls[event.playerId] ?? 0) + event.delta;
      return { ...state, bankrolls };
    }

    case "BETS_OPENED": {
      // Opened again before its result, a round goes on, with the bets made so far.
      const closed = state.rounds.find((r) => r.id === event.roundId);
      if (closed && closed.status !== "closed") return state;
      const round = {
        id: event.roundId,
        status: "open" as const,
        openedAt: closed?.openedAt ?? event.at,
        ...(event.closesAt !== undefined ? { closesAt: event.closesAt } : {}),
      };
      return {
        ...state,
        bets: carryBets(state, event.roundId),
        rounds: [...state.rounds.filter((r) => r !== closed), round],
      };
    }

    case "BET_PLACED": {
      const round = state.rounds.find((r) => r.id === event.bet.roundId);
      if (!round || round.status !== "open") {
        return state;
      }
      let next = { ...state, bets: [...state.bets, event.bet] };
      if (state.participation.bank === "house" && !event.bet.declared) {
        const bankrolls = { ...state.bankrolls };
        bankrolls[event.bet.playerId] = (bankrolls[event.bet.playerId] ?? 0) - event.bet.amount;
        next = { ...next, bankrolls };
      }
      return next;
    }

    case "BET_UPDATED": {
      const bet = state.bets.find((b) => b.id === event.betId);
      if (!bet) return state;
      const round = state.rounds.find((r) => r.id === bet.roundId);
      if (!round || round.status !== "open") return state;

      let bankrolls = state.bankrolls;
      if (
        state.participation.bank === "house" &&
        !bet.declared &&
        event.patch.amount !== undefined
      ) {
        const delta = event.patch.amount - bet.amount;
        bankrolls = { ...state.bankrolls };
        bankrolls[bet.playerId] = (bankrolls[bet.playerId] ?? 0) - delta;
      }

      const bets = state.bets.map((b) => (b.id === event.betId ? { ...b, ...event.patch } : b));
      return { ...state, bets, bankrolls };
    }

    case "BET_REMOVED": {
      const bet = state.bets.find((b) => b.id === event.betId);
      // A bet that has been paid or collected can't be taken back as well.
      if (!bet || !isBetOnFelt(state, bet)) return state;
      // Nor can a player take one back once the betting has closed (SPEC.md §13.1).
      const isOpen = state.rounds.find((r) => r.id === bet.roundId)?.status === "open";
      if (!isOpen && event.by !== "dealer") return state;
      let bankrolls = state.bankrolls;
      if (state.participation.bank === "house" && !bet.declared) {
        bankrolls = { ...state.bankrolls };
        bankrolls[bet.playerId] = (bankrolls[bet.playerId] ?? 0) + bet.amount;
      }
      return {
        ...state,
        bets: state.bets.filter((b) => b.id !== event.betId),
        bankrolls,
      };
    }

    case "BETS_CLOSED": {
      const rounds = state.rounds.map((r) =>
        r.id === event.roundId ? { ...r, status: "closed" as const, closedAt: event.at } : r,
      );
      return { ...state, rounds };
    }

    case "RESULT_RECORDED": {
      const withResult = appendSeriesResult(state, event.result as ResultEnvelope<Result>);
      const roundId = event.result.roundId;
      if (!roundId) return withResult;
      const round = withResult.rounds.find((r) => r.id === roundId);
      if (!round || round.status === "settled") return withResult;

      const priorSettlements = withResult.settlements[roundId];
      let next = withResult;
      if (priorSettlements && withResult.participation.bank === "house") {
        const roundBets = withResult.bets.filter((b) => b.roundId === roundId);
        next = applySettlementBankrolls(next, priorSettlements, roundBets, true);
      }

      return settleRound(next, roundId, event.result as ResultEnvelope<Result>, ctx);
    }

    // `replay` has already put these right where the result was recorded, with the bets on it.
    case "RESULT_EDITED":
      return replaceSeriesResult(state, event.result as ResultEnvelope<Result>);

    case "RESULT_DELETED":
      return removeSeriesResult(state, event.resultId);

    case "RESULT_UNDONE": {
      const affectedRound = state.rounds.find((r) => r.resultId === event.resultId);
      const withList = removeSeriesResult(state, event.resultId);
      if (!affectedRound) return withList;
      return makeRoundNext(reverseSettlementForRound(withList, affectedRound.id), affectedRound.id);
    }

    case "SERIES_ENDED":
      return {
        ...state,
        currentSeriesSeed: event.seed ?? null,
      };

    case "LIVE_INPUT":
    case "VIRTUAL_PENDING":
    case "ANIMATION_PREVIEW":
    case "SESSION_ENDED":
    case "DEALER_CHANGED":
    case "TURN_ASSIGNED":
    case "PLAYER_ACTION":
      return state;

    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}
