import type { BetsView, LayoutPreset, TableMeta } from "@casino-lord/core";
import { handValue, resolveRoundSeats } from "../engine.js";
import type { BlackjackRules } from "../rules.js";
import { blackjackStats } from "../stats.js";
import type { BlackjackState } from "../state.js";
import type { BlackjackResult, Card, HandInput, Seat, SeatOutcome } from "../types.js";
import { PlayingCard } from "@casino-lord/ui";
import {
  dealerStatusLabel,
  cardLabel,
  handTotalLabel,
  isHoleCardHidden,
  outcomeColor,
  outcomeDisplayLabel,
} from "./card-display.js";
import "./blackjack-tokens.css";
import "./display-view.css";

export interface DisplayViewProps {
  state: BlackjackState;
  rules: BlackjackRules;
  table: TableMeta;
  bets: BetsView;
  layout: LayoutPreset;
}

function renderCard(card: Card) {
  return <PlayingCard rank={card.rank} suit={card.suit} size="md" label={cardLabel(card)} />;
}

/** The hole card's back: nothing about the card itself reaches the page. */
function renderFaceDown() {
  return <PlayingCard faceDown size="md" label="Face-down card" />;
}

/** What the board shows: the round being dealt, or between rounds the last round's result. */
interface Board {
  dealer: Card[];
  seats: Partial<Record<Seat, HandInput[]>>;
  holeHidden: boolean;
  status: string;
  /** Set between rounds: the id of the round on show. */
  lastRoundId: string | null;
}

function hasLiveRound(state: BlackjackState): boolean {
  const { dealer, seats } = state.liveInput;
  return dealer.length > 0 || Object.values(seats).some((hands) => (hands?.length ?? 0) > 0);
}

function resultStatusLabel(dealer: BlackjackResult["dealer"]): string {
  if (dealer.blackjack) return "DEALER BLACKJACK";
  if (dealer.bust) return `DEALER BUST ${dealer.total ?? ""}`.trim();
  return dealer.total !== null ? `DEALER ${dealer.total} — stands` : "";
}

function boardFor(state: BlackjackState, rules: BlackjackRules): Board {
  const live = state.liveInput;
  const last = state.rounds[state.rounds.length - 1];
  // SPEC-BLACKJACK §4.2: when a round is recorded its badges settle and stay on the board.
  // The reducer clears the live input at that moment, so between rounds the board shows
  // the last recorded round (a virtual round's dealer draws only ever arrive this way).
  if (!hasLiveRound(state) && last) {
    return {
      dealer: last.data.dealer.cards,
      seats: last.data.seats,
      holeHidden: false,
      status: resultStatusLabel(last.data.dealer),
      lastRoundId: last.id,
    };
  }
  const holeHidden = isHoleCardHidden(live);
  // A virtual round deals every card, but its seats are settled only when it is recorded,
  // after the dealer plays; a physical full-depth round resolves as the dealer enters cards.
  const seats =
    rules.entryDepth === "full" && !live.virtual
      ? (resolveRoundSeats(live.seats, live.dealer, rules) as Board["seats"])
      : live.seats;
  const validation = state.roundEvaluation.dealerValidation;
  const upCard = live.dealer[0];
  const status =
    holeHidden && live.dealer.length > 1 && upCard
      ? `DEALER SHOWS ${handValue([upCard]).total}`
      : dealerStatusLabel(validation.dealerStatus, validation.total, validation.soft);
  return { dealer: live.dealer, seats, holeHidden, status, lastRoundId: null };
}

function SeatPanel({
  seat,
  hands,
  rules,
}: {
  seat: Seat;
  hands: HandInput[];
  rules: BlackjackRules;
}) {
  const active = hands.length > 0;
  return (
    <div
      class={`display-view__seat${active ? "" : " display-view__seat--empty"}`}
      data-testid={`seat-${seat}`}
      data-seat={String(seat)}
    >
      <div class="display-view__seat-label">SEAT {seat}</div>
      {!active && <span>—</span>}
      {hands.map((hand, hi) => {
        const { label } = handTotalLabel(hand, rules);
        const outcome = hand.outcome;
        return (
          <div class="display-view__hand" key={hi} data-testid={`seat-${seat}-hand-${hi}`}>
            {/* Cards show whenever the hand has them: full depth, or any virtual round. */}
            {hand.cards.length > 0 && (
              <div
                class="display-view__hand-cards"
                style={{ "--cards": String(hand.cards.length) }}
              >
                {hand.cards.map((c, ci) => (
                  <span key={ci}>{renderCard(c)}</span>
                ))}
              </div>
            )}
            {hand.cards.length > 0 && <div class="display-view__hand-total">{label}</div>}
            {hand.doubled && <span class="display-view__hand-tag">×2</span>}
            {outcome && (
              <div
                class="display-view__outcome"
                style={{ color: outcomeColor(outcome) }}
                data-testid={`seat-${seat}-outcome-${hi}`}
              >
                {outcomeDisplayLabel(outcome as SeatOutcome)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function DisplayView({ state, rules, layout }: DisplayViewProps) {
  const layoutId = layout.id;
  const stats = blackjackStats(state, rules);
  const showLargeStats = layoutId === "stats-focus";
  const board = boardFor(state, rules);
  const showLast = board.lastRoundId !== null;
  // A face-down card stands in for a hole card that is not entered yet.
  const dealerCards =
    board.holeHidden && board.dealer.length === 1 && rules.peek
      ? [...board.dealer, null]
      : board.dealer;

  return (
    <div
      // A new key per round restarts the hold timer below for every recorded round.
      key={board.lastRoundId ?? "live"}
      class={`blackjack-display display-view display-view--${layoutId}${showLast ? " display-view--last-round" : ""}`}
      data-testid="display-view"
      data-layout={layoutId}
      style={{ "--round-hold": `${rules.roundHoldMs}ms` }}
    >
      <div class="display-view__dealer" data-testid="dealer-hand">
        <div class="display-view__dealer-label">
          DEALER
          {showLast && (
            <span class="display-view__last-tag" data-testid="last-round-tag">
              LAST ROUND
            </span>
          )}
        </div>
        <div
          class="display-view__dealer-cards"
          style={{ "--cards": String(Math.max(dealerCards.length, 1)) }}
        >
          {dealerCards.length === 0 && "—"}
          {dealerCards.map((c, i) => (
            <span key={i}>
              {c === null || (board.holeHidden && i === 1) ? renderFaceDown() : renderCard(c)}
            </span>
          ))}
        </div>
        <div class="display-view__dealer-status" data-testid="dealer-status">
          {board.status}
        </div>
      </div>

      <div class="display-view__seats">
        {Array.from({ length: rules.seats }, (_, i) => {
          const seat = (i + 1) as Seat;
          return <SeatPanel key={seat} seat={seat} hands={board.seats[seat] ?? []} rules={rules} />;
        })}
      </div>

      <div class="display-view__footer">
        <div class="display-view__shoe">
          <div>
            SHOE {state.penetrationPct}%{state.penetrationEstimated ? " (est.)" : ""}
          </div>
          <div class="display-view__shoe-bar">
            <div
              class="display-view__shoe-fill"
              style={{ width: `${Math.min(100, state.penetrationPct)}%` }}
            />
          </div>
          <div>
            Cards {state.cardsSeen} / {state.cardsTotal}
          </div>
        </div>
        {/* The side column shows the headline stats; Stats Focus lists all of them here. */}
        {showLargeStats && (
          <div class="display-view__stats">
            {stats.map((row) => (
              <span class="display-view__stat" key={row.label}>
                {row.label}: {row.value}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
