import type { BetsView, LayoutPreset, TableMeta } from "@casino-lord/core";
import { resolveRoundSeats } from "../engine.js";
import type { BlackjackRules } from "../rules.js";
import { blackjackStats } from "../stats.js";
import type { BlackjackState } from "../state.js";
import type { HandInput, Seat, SeatOutcome } from "../types.js";
import { PlayingCard } from "@casino-lord/ui";
import {
  dealerStatusLabel,
  cardLabel,
  handTotalLabel,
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

function renderCard(card: { rank: string; suit: string | null }, faceDown = false) {
  return (
    <PlayingCard
      rank={card.rank}
      suit={card.suit}
      faceDown={faceDown}
      size="md"
      label={faceDown ? "Face-down card" : cardLabel(card as import("../types.js").Card)}
    />
  );
}

function resolvedHands(
  seat: Seat,
  hands: HandInput[] | undefined,
  state: BlackjackState,
  rules: BlackjackRules,
): HandInput[] {
  if (!hands?.length) return [];
  if (rules.entryDepth === "full") {
    const resolved = resolveRoundSeats(state.liveInput.seats, state.liveInput.dealer, rules);
    return resolved[seat] ?? hands;
  }
  return hands;
}

function SeatPanel({
  seat,
  hands,
  rules,
  entryDepth,
}: {
  seat: Seat;
  hands: HandInput[];
  rules: BlackjackRules;
  entryDepth: BlackjackRules["entryDepth"];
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
            {entryDepth === "full" && hand.cards.length > 0 && (
              <div
                class="display-view__hand-cards"
                style={{ "--cards": String(hand.cards.length) }}
              >
                {hand.cards.map((c, ci) => (
                  <span key={ci}>{renderCard(c)}</span>
                ))}
              </div>
            )}
            {entryDepth === "full" && hand.cards.length > 0 && (
              <div class="display-view__hand-total">{label}</div>
            )}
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
  const { liveInput, roundEvaluation } = state;
  const validation = roundEvaluation.dealerValidation;
  const stats = blackjackStats(state, rules);
  const showLargeStats = layoutId === "stats-focus";

  const dealerCards = liveInput.dealer;
  const holeHidden = dealerCards.length === 1;

  return (
    <div
      class={`blackjack-display display-view display-view--${layoutId}`}
      data-testid="display-view"
      data-layout={layoutId}
    >
      <div class="display-view__dealer" data-testid="dealer-hand">
        <div class="display-view__dealer-label">DEALER</div>
        <div
          class="display-view__dealer-cards"
          style={{ "--cards": String(Math.max(dealerCards.length, 1)) }}
        >
          {dealerCards.length === 0 && "—"}
          {dealerCards.map((c, i) => (
            <span key={i}>{renderCard(c, holeHidden && i === 1)}</span>
          ))}
        </div>
        <div class="display-view__dealer-status">
          {dealerStatusLabel(validation.dealerStatus, validation.total, validation.soft)}
        </div>
      </div>

      <div class="display-view__seats">
        {Array.from({ length: rules.seats }, (_, i) => {
          const seat = (i + 1) as Seat;
          const hands = resolvedHands(seat, liveInput.seats[seat], state, rules);
          return (
            <SeatPanel
              key={seat}
              seat={seat}
              hands={hands}
              rules={rules}
              entryDepth={rules.entryDepth}
            />
          );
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
