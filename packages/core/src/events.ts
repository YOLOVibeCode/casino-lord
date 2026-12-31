import type { GameId, Participation } from "./types.js";
import type { PlacedBet, Player, ResultEnvelope } from "./data-model.js";
import type { TableSettings } from "./settings.js";

export interface TableEventEnvelope {
  seq: number;
  at: string;
}

export type TableEventType =
  | "TABLE_CREATED"
  | "SETTINGS_CHANGED"
  | "PARTICIPATION_CHANGED"
  | "SERIES_STARTED"
  | "SERIES_ENDED"
  | "SESSION_ENDED"
  | "DEALER_CHANGED"
  | "LIVE_INPUT"
  | "VIRTUAL_PENDING"
  | "RESULT_RECORDED"
  | "RESULT_UNDONE"
  | "RESULT_EDITED"
  | "RESULT_DELETED"
  | "ANIMATION_PREVIEW"
  | "PLAYER_JOINED"
  | "PLAYER_UPDATED"
  | "PLAYER_REMOVED"
  | "BANK_ISSUED"
  | "BANK_ADJUSTED"
  | "BETS_OPENED"
  | "BET_PLACED"
  | "BET_UPDATED"
  | "BET_REMOVED"
  | "BETS_CLOSED"
  | "TURN_ASSIGNED"
  | "PLAYER_ACTION";

export type TableEvent = TableEventEnvelope &
  (
    | { type: "TABLE_CREATED"; game: GameId; participation: Participation; settings: TableSettings }
    | { type: "SETTINGS_CHANGED"; patch: Partial<TableSettings> }
    | { type: "PARTICIPATION_CHANGED"; participation: Participation }
    | { type: "SERIES_STARTED"; seriesId: string; label?: string; auto?: boolean; commit?: string }
    | { type: "SERIES_ENDED"; seriesId: string; seed?: string }
    | { type: "SESSION_ENDED" }
    | { type: "DEALER_CHANGED" }
    | { type: "LIVE_INPUT"; payload: unknown; source: "dealer" | "system" }
    | { type: "VIRTUAL_PENDING"; kind: "dice" | "shoe" | "wheel"; untilAt: string }
    | { type: "RESULT_RECORDED"; result: ResultEnvelope<unknown> }
    | { type: "RESULT_UNDONE"; resultId: string }
    | { type: "RESULT_EDITED"; result: ResultEnvelope<unknown> }
    | { type: "RESULT_DELETED"; resultId: string }
    | { type: "ANIMATION_PREVIEW"; eventId: string }
    | { type: "PLAYER_JOINED"; player: Player }
    | {
        type: "PLAYER_UPDATED";
        playerId: string;
        patch: Partial<Pick<Player, "name" | "color" | "seat" | "status">>;
      }
    | { type: "PLAYER_REMOVED"; playerId: string; reason?: string }
    | {
        type: "BANK_ISSUED";
        playerId: string;
        amount: number;
        reason: "buyin" | "rebuy" | "bonus" | "correction";
      }
    | { type: "BANK_ADJUSTED"; playerId: string; delta: number; reason: string }
    | { type: "BETS_OPENED"; roundId: string; closesAt?: string }
    | { type: "BET_PLACED"; bet: PlacedBet }
    | {
        type: "BET_UPDATED";
        betId: string;
        patch: Partial<Pick<PlacedBet, "amount" | "working">>;
      }
    | { type: "BET_REMOVED"; betId: string; by?: "dealer" | "player" }
    | { type: "BETS_CLOSED"; roundId: string; by: "dealer" | "timer" | "auto" }
    | {
        type: "TURN_ASSIGNED";
        playerId: string | null;
        role: "shooter" | "seat";
        auto?: boolean;
      }
    | { type: "PLAYER_ACTION"; playerId: string; action: unknown; intent?: boolean }
  );

const EPHEMERAL: ReadonlySet<TableEventType> = new Set([
  "LIVE_INPUT",
  "VIRTUAL_PENDING",
  "ANIMATION_PREVIEW",
]);

export function isPersistedEvent(event: TableEvent): boolean {
  return !EPHEMERAL.has(event.type);
}

/**
 * Events after which an earlier live input no longer applies: a recorded result ends the
 * round (every game clears its live input then), and a series boundary resets the table.
 * Stores that keep the latest live input beside the log use this to drop a stale one.
 */
export function endsLiveInput(event: Pick<TableEvent, "type">): boolean {
  return (
    event.type === "RESULT_RECORDED" ||
    event.type === "SERIES_STARTED" ||
    event.type === "SERIES_ENDED"
  );
}

/**
 * Whether a result started this series (SPEC.md §8.6), rather than the dealer. A virtual series
 * has its own shuffle and never counts: its results can't be taken back.
 */
export function isAutomaticStart(event: TableEvent): boolean {
  return event.type === "SERIES_STARTED" && event.auto === true && event.commit === undefined;
}
