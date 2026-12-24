import type { BetsView, BettingRound } from "@casino-lord/core";
import { Icon } from "@casino-lord/ui";
import { useId, useState } from "preact/hooks";
import "./betting-bar.css";

export interface BettingBarProps {
  round: BettingRound | null;
  betsView: BetsView;
  countdownSec: number | null;
  onToggle: () => void;
}

function chipsAndBets(amount: number, count: number): string {
  return `${amount.toLocaleString()} chips · ${count} ${count === 1 ? "bet" : "bets"}`;
}

/**
 * The dealer's betting control. On a phone it is one row (toggle, status, round total) and the
 * per-zone totals open from the total; wider screens always show them.
 */
export function BettingBar({ round, betsView, countdownSec, onToggle }: BettingBarProps) {
  const [showTotals, setShowTotals] = useState(false);
  const zonesId = useId();
  const isOpen = round?.status === "open";
  const isClosed = round?.status === "closed";

  const statusLabel = isOpen ? "BETS OPEN" : isClosed ? "NO MORE BETS" : "BETS — idle";

  const friendlyStatus = isOpen
    ? countdownSec !== null
      ? `Bets open · ${countdownSec} s`
      : "Bets open"
    : isClosed
      ? "Bets closed"
      : "No round yet";

  const toggleLabel = isOpen ? "CLOSE BETS" : "OPEN BETS";
  const toggleClass = isOpen
    ? "betting-bar__toggle betting-bar__toggle--open"
    : isClosed
      ? "betting-bar__toggle betting-bar__toggle--closed"
      : "betting-bar__toggle betting-bar__toggle--idle";

  const total = betsView.summaries.reduce(
    (sum, row) => ({ amount: sum.amount + row.amount, count: sum.count + row.count }),
    { amount: 0, count: 0 },
  );

  return (
    <div class={`betting-bar${showTotals ? " betting-bar--totals" : ""}`} data-testid="betting-bar">
      <button type="button" class={toggleClass} data-testid="betting-toggle-btn" onClick={onToggle}>
        {toggleLabel}
      </button>
      <div class="betting-bar__info">
        <span class="betting-bar__status">{statusLabel}</span>
        <span class="betting-bar__friendly">{friendlyStatus}</span>
        {countdownSec !== null && isOpen && (
          <span class="betting-bar__countdown" data-testid="betting-countdown">
            · 0:{String(countdownSec).padStart(2, "0")}
          </span>
        )}
      </div>
      {betsView.summaries.length > 0 && (
        <>
          <button
            type="button"
            class="betting-bar__total"
            data-testid="betting-bar-total"
            aria-expanded={showTotals}
            aria-controls={zonesId}
            onClick={() => setShowTotals((v) => !v)}
          >
            <span>{total.amount.toLocaleString()} chips</span>
            <Icon name={showTotals ? "chevron-up" : "chevron-down"} />
          </button>
          <div class="betting-bar__zones" id={zonesId}>
            <span class="betting-bar__legend">
              Totals for current round · {total.count} {total.count === 1 ? "bet" : "bets"}
            </span>
            {betsView.summaries.map((row) => (
              <span key={row.label} class="betting-bar__side">
                {row.label} {chipsAndBets(row.amount, row.count)}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
