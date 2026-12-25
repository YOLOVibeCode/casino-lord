import { cardName } from "@casino-lord/ui";
import { cardValue } from "../cards.js";
import type { Card, Rank, SlotId, Suit } from "../types.js";

export const PLAYER_SLOTS: SlotId[] = ["P1", "P2", "P3"];
export const BANKER_SLOTS: SlotId[] = ["B1", "B2", "B3"];

export function isRedSuit(suit: Suit | null): boolean {
  return suit === "H" || suit === "D";
}

/** A card in words for screen readers: "7 of hearts". */
export function slotCardName(card: Card): string {
  return cardName(card.rank, card.suit);
}

/** The cards dealt to these slots, in slot order. */
export function slotCards(cards: Partial<Record<SlotId, Card>>, slots: SlotId[]): Card[] {
  return slots.map((slot) => cards[slot]).filter((card): card is Card => Boolean(card));
}

export function cardValueLabel(rank: Rank): number {
  return cardValue(rank);
}

export function outcomeDisplayLabel(outcome: "P" | "B" | "T"): string {
  switch (outcome) {
    case "P":
      return "PLAYER";
    case "B":
      return "BANKER";
    case "T":
      return "TIE";
  }
}
