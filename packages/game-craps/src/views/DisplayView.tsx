import { Icon, Puck } from "@casino-lord/ui";
import { useEffect, useRef } from "preact/hooks";
import type { BetsView, LayoutPreset, TableMeta } from "@casino-lord/core";
import { theoreticalDistribution } from "../engine.js";
import type { CrapsRules } from "../rules.js";
import type { CrapsState, Point, RollRecord } from "../types.js";
import { DicePair } from "./DiceFace.js";
import { rollBadge } from "./dice-display.js";
import { RollBadge } from "./RollBadge.js";
import "./craps-tokens.css";
import "./display-view.css";

const POINTS: Point[] = [4, 5, 6, 8, 9, 10];

export interface DisplayViewProps {
  state: CrapsState;
  rules: CrapsRules;
  table: TableMeta;
  bets: BetsView;
  layout: LayoutPreset;
}

function distributionCounts(state: CrapsState, rules: CrapsRules): number[] {
  if (rules.distributionWindow === "shooter") {
    const dist = Array.from({ length: 13 }, () => 0);
    for (const roll of state.shooter.rolls) {
      dist[roll.total] = (dist[roll.total] ?? 0) + 1;
    }
    return dist;
  }
  return state.table.distribution;
}

function pointsMadeOnBox(state: CrapsState, box: Point): boolean {
  return state.shooter.distinctPointsMade.includes(box);
}

function PuckBoard({ state, compact }: { state: CrapsState; compact?: boolean }) {
  const puckOn = state.phase === "point" && state.point !== null;
  return (
    <div class={`craps-puck-board${compact ? " craps-puck-board--compact" : ""}`}>
      {POINTS.map((box) => {
        const isPoint = state.point === box;
        const made = pointsMadeOnBox(state, box);
        return (
          <div
            key={box}
            class={`craps-puck-board__box${isPoint ? " craps-puck-board__box--active" : ""}`}
            data-testid={`point-box-${box}`}
          >
            <span class="craps-puck-board__num">{box}</span>
            {puckOn && isPoint && (
              <Puck on class="craps-puck-board__puck craps-puck-board__puck--on" testId="puck" />
            )}
            {made && (
              <span class="craps-puck-board__made">
                <Icon name="check" label={`${box} made`} />
              </span>
            )}
          </div>
        );
      })}
      {!puckOn && (
        <Puck
          on={false}
          class="craps-puck-board__off craps-puck-board__puck craps-puck-board__puck--off"
          testId="puck"
        />
      )}
    </div>
  );
}

function HistoryStrip({ rolls }: { rolls: RollRecord[] }) {
  // Newest at the right (SPEC-CRAPS §4.2): keep it in view as rolls come in.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [rolls.length]);

  return (
    <div class="craps-history" data-testid="roll-history" ref={ref}>
      {rolls.map((roll) => {
        const badge = rollBadge(roll.info);
        return (
          <span key={roll.id} class="craps-history__item" data-testid={`history-roll-${roll.id}`}>
            <DicePair a={roll.a} b={roll.b} />
            <span class="craps-history__total">{roll.total}</span>
            {badge && <RollBadge kind={badge} class="craps-history__badge" />}
          </span>
        );
      })}
    </div>
  );
}

/** Bar width and gap in the distribution's viewBox; 11 totals (2–12) side by side. */
const BAR = 8;
const BAR_GAP = 2;
const BAR_AREA = 48;

function DistributionPanel({ counts }: { counts: number[] }) {
  const theoretical = theoreticalDistribution();
  const max = Math.max(...counts.slice(2, 13), 1);
  const width = 11 * BAR + 10 * BAR_GAP;
  return (
    <div class="craps-distribution" data-testid="distribution">
      <div class="craps-distribution__title">DISTRIBUTION</div>
      <svg
        class="craps-distribution__chart"
        viewBox={`0 0 ${width} ${BAR_AREA + 10}`}
        role="img"
        aria-label={`Roll totals: ${Array.from({ length: 11 }, (_, i) => `${i + 2}: ${counts[i + 2] ?? 0}`).join(", ")}`}
      >
        {Array.from({ length: 11 }, (_, i) => i + 2).map((total, i) => {
          const count = counts[total] ?? 0;
          const x = i * (BAR + BAR_GAP);
          const h = (count / max) * BAR_AREA;
          const ref = Math.min(BAR_AREA, (theoretical[total] ?? 0) * max * BAR_AREA);
          return (
            <g key={total}>
              <rect
                class="craps-distribution__ref"
                x={x}
                y={BAR_AREA - ref}
                width={BAR}
                height={ref}
              />
              {count > 0 && (
                <rect
                  class="craps-distribution__bar"
                  x={x}
                  y={BAR_AREA - h}
                  width={BAR}
                  height={h}
                  rx="1"
                />
              )}
              <text
                class="craps-distribution__label"
                x={x + BAR / 2}
                y={BAR_AREA + 8}
                text-anchor="middle"
                font-size="6.5"
              >
                {total}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function HardwaysPanel({ state }: { state: CrapsState }) {
  const hw = state.shooter.hardWays;
  return (
    <div class="craps-hardways" data-testid="hardways-panel">
      HARD WAYS 4:{hw["4"]} 6:{hw["6"]} 8:{hw["8"]} 10:{hw["10"]}
    </div>
  );
}

function FireProgress({ state, rules }: { state: CrapsState; rules: CrapsRules }) {
  if (!rules.trackFire) return null;
  const filled = state.shooter.distinctPointsMade.length;
  return (
    <div class="craps-fire" data-testid="fire-progress" aria-label={`Fire bet: ${filled} of 6`}>
      FIRE{" "}
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} class={i < filled ? "craps-fire__dot--on" : "craps-fire__dot"}>
          <Icon name={i < filled ? "dot" : "ring"} />
        </span>
      ))}
    </div>
  );
}

function AtsProgress({ state, rules }: { state: CrapsState; rules: CrapsRules }) {
  if (!rules.trackAllTallSmall) return null;
  return (
    <div class="craps-ats" data-testid="ats-progress">
      SMALL: {state.shooter.ats.small.join(",") || "—"} · TALL:{" "}
      {state.shooter.ats.tall.join(",") || "—"}
    </div>
  );
}

function HeaderStats({
  state,
  table,
  rules,
}: {
  state: CrapsState;
  table: TableMeta;
  rules: CrapsRules;
}) {
  const shooterLabel = state.seriesLabel ?? `Shooter ${table.seriesNumber}`;
  const pointText =
    state.phase === "point" && state.point !== null ? ` · Point ON ${state.point}` : "";
  return (
    <header class="craps-display__header">
      <span>
        {shooterLabel} · Roll {state.shooter.rollCount}
        {pointText}
      </span>
      <span>
        POINTS MADE {state.shooter.pointsMade}
        <FireProgress state={state} rules={rules} />
      </span>
    </header>
  );
}

export function DisplayView({ state, rules, table, layout }: DisplayViewProps) {
  const layoutId = layout.id;
  const counts = distributionCounts(state, rules);
  const showHistory = layoutId !== "puck-focus";
  const showDistribution = layoutId === "classic" || layoutId === "history-focus";
  const compactPuck = layoutId === "history-focus";

  return (
    <div
      class={`craps-display display-view display-view--${layoutId}`}
      data-testid="display-view"
      data-layout={layoutId}
    >
      <HeaderStats state={state} table={table} rules={rules} />
      <PuckBoard state={state} compact={compactPuck} />

      <div class="craps-display__now">
        {rules.showLiveDice && (state.liveInput.a !== null || state.liveInput.b !== null) ? (
          <div class="craps-display__live" data-testid="last-roll-dice">
            <DicePair a={state.liveInput.a} b={state.liveInput.b} size="lg" />
          </div>
        ) : (
          state.lastRoll &&
          state.lastRoll.a !== null &&
          state.lastRoll.b !== null && (
            <div class="craps-display__live" data-testid="last-roll">
              <DicePair a={state.lastRoll.a} b={state.lastRoll.b} size="lg" />
            </div>
          )
        )}
        {state.lastRoll && (
          <div class="craps-display__last-roll">
            <span class="craps-display__last-label">LAST</span>
            <span class="craps-display__last-total">{state.lastRoll.total}</span>
            {state.lastRoll.hard === true && <span class="craps-display__last-hard">HARD</span>}
          </div>
        )}
      </div>

      <div class="craps-display__body">
        {showHistory && <HistoryStrip rolls={state.shooter.rolls} />}
        {showDistribution && <DistributionPanel counts={counts} />}
      </div>

      <div class="craps-display__footer">
        <HardwaysPanel state={state} />
        <AtsProgress state={state} rules={rules} />
        <span data-testid="table-stats">
          TABLE: {state.table.rolls} rolls · {state.table.shooters} shooters
        </span>
      </div>
    </div>
  );
}
