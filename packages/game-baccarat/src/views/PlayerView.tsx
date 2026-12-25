import type { BettingRound, PlayerState } from "@casino-lord/core";
import {
  CardList,
  FeltZones,
  PlayingCard,
  usePlayerBetting,
  type FeltZoneDef,
} from "@casino-lord/ui";
import { Fragment } from "preact";
import type { BaccaratBetId } from "../bet-target.js";
import type { BaccaratRules } from "../rules.js";
import type { BaccaratState } from "../state.js";
import type { BaccaratResult, SlotId } from "../types.js";
import { BANKER_SLOTS, outcomeDisplayLabel, PLAYER_SLOTS, slotCards } from "./card-display.js";
import { MiniBigRoad } from "./MiniBigRoad.js";
import "./player-view.css";

export interface PlayerViewProps {
  state: BaccaratState;
  rules: BaccaratRules;
  me: PlayerState;
  round: BettingRound;
  place: (bet: {
    playerId: string;
    roundId: string;
    type: string;
    amount: number;
    declared: boolean;
    working: boolean;
    originRoundId: string;
  }) => void;
  remove: (betId: string) => void;
  act: (action: never) => void;
}

function formatPayout(betId: BaccaratBetId, rules: BaccaratRules): string {
  switch (betId) {
    case "player":
      return "1:1";
    case "banker":
      if (rules.bankerCommission === 0) {
        return "1:2 on 6";
      }
      return `1:1 −${Math.round(rules.bankerCommission * 100)}%`;
    case "tie":
      return `${rules.tiePayout}:1`;
    case "player_pair":
    case "banker_pair":
      return `${rules.pairPayout}:1`;
  }
}

function lastResult(state: BaccaratState): BaccaratResult | null {
  const last = state.results[state.results.length - 1];
  return last?.data ?? null;
}

/** "Last hand: P 7♥ K♠ =7 · B 4♦ 5♣ =9", with the suits drawn as shapes. */
function LastHand({ result }: { result: BaccaratResult }) {
  const hasCards = result.cards !== null && Object.keys(result.cards).length > 0;
  const side = (letter: "P" | "B", slots: SlotId[], total: number | null) => {
    const cards = hasCards ? slotCards(result.cards!, slots) : [];
    if (cards.length > 0) {
      return (
        <>
          {letter} <CardList cards={cards} /> ={total}
        </>
      );
    }
    return total !== null ? `${letter} =${total}` : null;
  };
  const parts = [
    side("P", PLAYER_SLOTS, result.playerTotal),
    side("B", BANKER_SLOTS, result.bankerTotal),
  ].filter((part) => part !== null);

  if (parts.length === 0) return <>Last hand: {outcomeDisplayLabel(result.outcome)}</>;
  return (
    <>
      Last hand:{" "}
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && " · "}
          {part}
        </Fragment>
      ))}
    </>
  );
}

export function PlayerView({ state, rules }: PlayerViewProps) {
  const { onZoneTap, onZoneLongPress } = usePlayerBetting();

  const zones: FeltZoneDef[] = [
    {
      id: "player_pair",
      label: "P PAIR",
      sublabel: formatPayout("player_pair", rules),
      color: "#64748b",
      target: "player_pair",
      className: "felt-zones__zone--side",
    },
    {
      id: "banker_pair",
      label: "B PAIR",
      sublabel: formatPayout("banker_pair", rules),
      color: "#64748b",
      target: "banker_pair",
      className: "felt-zones__zone--side",
    },
    {
      id: "player",
      label: "PLAYER",
      sublabel: formatPayout("player", rules),
      color: "#2563eb",
      target: "player",
      className: "felt-zones__zone--player",
    },
    {
      id: "tie",
      label: "TIE",
      sublabel: formatPayout("tie", rules),
      color: "#16a34a",
      target: "tie",
      className: "felt-zones__zone--tie",
    },
    {
      id: "banker",
      label: "BANKER",
      sublabel: formatPayout("banker", rules),
      color: "#e5322d",
      target: "banker",
      className: "felt-zones__zone--banker",
    },
  ];

  const result = lastResult(state);

  return (
    <div class="baccarat-player-view" data-testid="baccarat-player-view">
      <FeltZones
        layout="baccarat"
        zones={zones}
        onTap={(zone) => onZoneTap(String(zone.target))}
        onLongPress={(zone) => onZoneLongPress(String(zone.target))}
      />
      <div class="baccarat-player-view__road-wrap">
        <div class="baccarat-player-view__road-label">Mini big road</div>
        <MiniBigRoad grid={state.roads.bigRoad} visibleCols={8} />
      </div>
      {result && (
        <div class="baccarat-player-view__last-hand" data-testid="last-hand-line">
          {result.cards && (
            <div class="baccarat-player-view__last-cards" aria-hidden="true">
              {PLAYER_SLOTS.map((slot) => result.cards?.[slot]).map((card, i) =>
                card ? (
                  <PlayingCard key={`p-${i}`} rank={card.rank} suit={card.suit} size="sm" />
                ) : null,
              )}
              {BANKER_SLOTS.map((slot) => result.cards?.[slot]).map((card, i) =>
                card ? (
                  <PlayingCard key={`b-${i}`} rank={card.rank} suit={card.suit} size="sm" />
                ) : null,
              )}
            </div>
          )}
          <p>
            <LastHand result={result} />
            {result.outcome && hasDetailedHand(result)
              ? ` · ${outcomeDisplayLabel(result.outcome)}`
              : ""}
          </p>
        </div>
      )}
    </div>
  );
}

function hasDetailedHand(result: BaccaratResult): boolean {
  return (
    (result.cards !== null && Object.keys(result.cards).length > 0) ||
    result.playerTotal !== null ||
    result.bankerTotal !== null
  );
}
