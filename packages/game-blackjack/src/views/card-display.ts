import { cardName } from "@casino-lord/ui";
import { formatCard } from "../cards.js";
import { handValue } from "../engine.js";
import type { BlackjackRules } from "../rules.js";
import type { BlackjackLiveInput, Card, HandInput, SeatOutcome, Suit } from "../types.js";

/**
 * The dealer's hole card stays face down until the dealer plays (SPEC-BLACKJACK §4.2, §13.4):
 * on a physical table until the dealer enters it, and on a virtual table through the deal,
 * the insurance window and every player's turn, although the shoe already dealt it.
 */
export function isHoleCardHidden(live: BlackjackLiveInput): boolean {
  if (live.dealer.length === 1) return true;
  const phase = live.virtual?.phase;
  return phase === "deal" || phase === "insurance" || phase === "player";
}

export function isRedSuit(suit: Suit | null): boolean {
  return suit === "H" || suit === "D";
}

/** A card in words for screen readers: "King of spades". */
export function cardLabel(card: Card): string {
  return cardName(card.rank, card.suit);
}

export function handTotalLabel(
  hand: HandInput,
  rules: BlackjackRules,
): { total: number | null; label: string } {
  if (hand.outcome !== null && hand.cards.length === 0) {
    return { total: null, label: outcomeDisplayLabel(hand.outcome) };
  }
  const hv = handValue(hand.cards, hand.fromSplit, rules.blackjackAfterSplit);
  if (hv.blackjack) return { total: hv.total, label: "BLACKJACK" };
  if (hv.bust) return { total: hv.total, label: "BUST" };
  const soft = hv.soft ? " soft" : "";
  return { total: hv.total, label: `= ${hv.total}${soft}` };
}

export function outcomeDisplayLabel(outcome: SeatOutcome): string {
  switch (outcome) {
    case "win":
      return "WIN";
    case "lose":
      return "LOSE";
    case "push":
      return "PUSH";
    case "blackjack":
      return "BLACKJACK";
    case "bust":
      return "BUST";
    case "surrender":
      return "SURRENDER";
  }
}

export function outcomeColor(outcome: SeatOutcome | null): string {
  switch (outcome) {
    case "win":
      return "#2BB673";
    case "blackjack":
      return "#D4AF37";
    case "lose":
    case "bust":
      return "#D7263D";
    case "push":
    case "surrender":
      return "#9AA0A6";
    default:
      return "#EDE6D6";
  }
}

export function dealerStatusLabel(status: string, total: number | null, soft: boolean): string {
  switch (status) {
    case "must_draw":
      return total !== null ? `Dealer ${total} — must draw` : "Enter dealer cards";
    case "bust":
      return `DEALER BUST ${total ?? ""}`.trim();
    case "blackjack":
      return "DEALER BLACKJACK";
    case "stands":
      return `DEALER ${total ?? ""}${soft ? " soft" : ""} — stands`.trim();
    default:
      return "";
  }
}

export function formatCardForExport(card: Card): string {
  return formatCard(card);
}
