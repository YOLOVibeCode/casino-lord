import { createContext } from "preact";
import { useContext } from "preact/hooks";

export interface PlayerBettingContextValue {
  selectedDenomination: number;
  showOthersBets: boolean;
  playerColor: string;
  bettingDisabled: boolean;
  getOwnStake: (zoneId: string) => number;
  getTableStake: (zoneId: string) => number;
  settlementFlash: "win" | "lose" | null;
  settlementByZone: Record<string, "win" | "lose">;
  /**
   * Adds a chip to a bet. `target` is the zone's bet target for games whose bets name one
   * (a blackjack bet names its seat; without it the bet cannot be matched to a hand).
   */
  onZoneTap: (betType: string, target?: unknown) => void;
  onZoneLongPress: (betType: string) => void;
}

export const PlayerBettingContext = createContext<PlayerBettingContextValue | null>(null);

export function usePlayerBetting(): PlayerBettingContextValue {
  const ctx = useContext(PlayerBettingContext);
  if (!ctx) {
    throw new Error("usePlayerBetting must be used within PlayerBettingContext.Provider");
  }
  return ctx;
}
