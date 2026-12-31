import type { Settlement } from "./betting.js";
import type { BettingRound, PlacedBet, Player } from "./data-model.js";
import type { GameModule } from "./game-module.js";
import type { BetsView } from "./platform-types.js";
import type { PlatformState } from "./platform-state.js";
import { getBankroll } from "./platform-state.js";

export function getCurrentRound(state: PlatformState): BettingRound | null {
  const active = state.rounds.filter((r) => r.status === "open" || r.status === "closed");
  if (active.length === 0) return null;
  return active[active.length - 1] ?? null;
}

export function getClosedRound(state: PlatformState): BettingRound | null {
  const closed = state.rounds.filter((r) => r.status === "closed");
  if (closed.length === 0) return null;
  return closed[closed.length - 1] ?? null;
}

type RoundEvent =
  { type: "BETS_OPENED"; roundId: string } | { type: "BETS_CLOSED"; roundId: string; by: "auto" };

/**
 * A round for a result that comes before the next one has opened (SPEC.md §13.1), if there are
 * bets riding on: a pass line would miss the roll. Empty when there is a round, or no such bet.
 */
export function roundForRidingBets(state: PlatformState, newRoundId: () => string): RoundEvent[] {
  if (getCurrentRound(state) || !state.bets.some((b) => isBetOnFelt(state, b))) return [];
  const roundId = newRoundId();
  return [
    { type: "BETS_OPENED", roundId },
    { type: "BETS_CLOSED", roundId, by: "auto" },
  ];
}

/**
 * What happens to the betting as the app starts to deal, spin or roll (SPEC.md §9.1): bets that
 * are open close, unless the table leaves that to the dealer.
 */
export function bettingBeforeDeal(state: PlatformState, newRoundId: () => string): RoundEvent[] {
  const round = getCurrentRound(state);
  if (round?.status !== "open") return roundForRidingBets(state, newRoundId);
  if (!state.settings.betting.autoCloseOnEntry) return [];
  return [{ type: "BETS_CLOSED", roundId: round.id, by: "auto" }];
}

export function getRoundBets(state: PlatformState, roundId: string): PlacedBet[] {
  return state.bets.filter((b) => b.roundId === roundId);
}

export function getRoundSettlements(state: PlatformState, roundId: string) {
  return state.settlements[roundId] ?? [];
}

/**
 * Whether a bet plays on after its round, given what the round's result did to it: left it
 * undecided, paid it with the stake still up, or nothing at all because the result was deleted.
 * Any other bet has been paid or collected and is off the table (SPEC.md §13.1).
 */
export function ridesOn(settlement: Settlement | undefined): boolean {
  return (
    settlement === undefined || settlement.outcome === "stay" || settlement.carry !== undefined
  );
}

/** Whether a bet's chips are on the table: waiting for a result, or riding on after one. */
export function isBetOnFelt(state: PlatformState, bet: PlacedBet): boolean {
  const round = state.rounds.find((r) => r.id === bet.roundId);
  if (!round) return false;
  if (round.status !== "settled") return true;
  return ridesOn(state.settlements[round.id]?.find((s) => s.betId === bet.id));
}

export function getChipsOnFelt(state: PlatformState): number {
  return state.bets.filter((b) => isBetOnFelt(state, b)).reduce((sum, b) => sum + b.amount, 0);
}

export function getChipsInBankrolls(state: PlatformState): number {
  return Object.values(state.bankrolls).reduce((sum, n) => sum + n, 0);
}

export interface ChipsInPlay {
  issued: number;
  inBankrolls: number;
  onFelt: number;
}

export function getChipsInPlay(state: PlatformState): ChipsInPlay {
  const inBankrolls = getChipsInBankrolls(state);
  const onFelt = getChipsOnFelt(state);
  return {
    issued: state.chipsIssuedTotal,
    inBankrolls,
    onFelt,
  };
}

export function buildBetsView<Rules, Result, LiveInput, State, BetTarget, Action>(
  state: PlatformState,
  module: GameModule<Rules, Result, LiveInput, State, BetTarget, Action>,
  moduleState: State,
): BetsView {
  const round = getCurrentRound(state);
  const roundBets = round ? getRoundBets(state, round.id) : [];
  const summaries = round
    ? module.bets.summary(roundBets as PlacedBet<BetTarget>[], moduleState)
    : [];
  const openRoundIds = new Set(state.rounds.filter((r) => r.status === "open").map((r) => r.id));
  const openBets = state.bets.filter((b) => openRoundIds.has(b.roundId));
  return { round, summaries, openBets };
}

export function getSettlementTicker(state: PlatformState, roundId: string): string {
  const settlements = getRoundSettlements(state, roundId);
  if (settlements.length === 0) return "";

  const betById = new Map(state.bets.map((b) => [b.id, b]));
  const playerById = new Map(state.players.map((p) => [p.id, p]));

  const parts: string[] = [];
  for (const s of settlements) {
    const bet = betById.get(s.betId);
    if (!bet) continue;
    const player = playerById.get(bet.playerId);
    const name = player?.name ?? bet.playerId;
    const sign = s.profit >= 0 ? "+" : "";
    parts.push(`${name} ${sign}${s.profit}`);
  }
  return parts.join(" · ");
}

export function canUndoResult(
  state: PlatformState,
  resultId: string,
): { ok: boolean; reason?: string } {
  if (state.participation.bank !== "house") return { ok: true };

  const affectedRound = state.rounds.find((r) => r.resultId === resultId);
  if (!affectedRound) return { ok: true };

  const affectedIndex = state.rounds.findIndex((r) => r.id === affectedRound.id);
  // Later by order or by time: a round that was undone once sits after the one that followed it.
  const laterRoundIds = new Set(
    state.rounds
      .filter((r, i) => i > affectedIndex || r.openedAt > affectedRound.openedAt)
      .map((r) => r.id),
  );
  const hasLaterBets = state.bets.some((b) => laterRoundIds.has(b.roundId));
  if (hasLaterBets) {
    return {
      ok: false,
      reason:
        "Undo blocked: there are bets on the next round. Edit the result in History instead, or void those bets first.",
    };
  }
  return { ok: true };
}

export function sortPlayers(
  players: Player[],
  state: PlatformState,
  sort: "bankroll" | "seat" | "joined",
): Player[] {
  const copy = [...players.filter((p) => p.status !== "removed")];
  switch (sort) {
    case "bankroll":
      return copy.sort((a, b) => getBankroll(state, b.id) - getBankroll(state, a.id));
    case "seat":
      return copy.sort((a, b) => (a.seat ?? 999) - (b.seat ?? 999));
    case "joined":
      return copy.sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime());
  }
}

/** A player in a seat, as a seat game's virtual dealer sees the table. */
export interface SeatedPlayer {
  seat: number;
  playerId: string;
}

/**
 * The players sitting in seats, in seat order: admitted (active or away) players with a
 * seat. If two claim one seat, the first to join keeps it. This is where people sit,
 * not what they bet, so a virtual dealer may deal by it (SPEC-BLACKJACK §13.4) and still
 * never see a wager.
 */
export function seatedPlayers(players: readonly Player[]): SeatedPlayer[] {
  const bySeat = new Map<number, Player>();
  for (const player of players) {
    if (player.status !== "active" && player.status !== "away") continue;
    const seat = player.seat;
    if (seat === undefined || !Number.isInteger(seat) || seat <= 0) continue;
    const holder = bySeat.get(seat);
    if (!holder || Date.parse(player.joinedAt) < Date.parse(holder.joinedAt)) {
      bySeat.set(seat, player);
    }
  }
  return [...bySeat.entries()]
    .sort(([a], [b]) => a - b)
    .map(([seat, player]) => ({ seat, playerId: player.id }));
}

export interface LeaderboardEntry {
  playerId: string;
  name: string;
  bankroll: number;
  net: number;
}

export function buildLeaderboard(
  state: PlatformState,
  buyInByPlayer: Record<string, number>,
): LeaderboardEntry[] {
  return state.players
    .filter((p) => p.status !== "removed")
    .map((p) => ({
      playerId: p.id,
      name: p.name,
      bankroll: getBankroll(state, p.id),
      net: getBankroll(state, p.id) - (buyInByPlayer[p.id] ?? 0),
    }));
}
