import type { BetsView, LayoutPreset, TableMeta } from "@casino-lord/core";
import { NumberDisc } from "@casino-lord/ui";
import type { RouletteRules } from "../rules.js";
import type { RouletteState } from "../state.js";
import type { Pocket } from "../types.js";
import { pocketKey } from "../wheel.js";
import { formatPocket, pocketColorClass } from "./colors.js";
import { WheelGraphic } from "./WheelGraphic.js";
import "./roulette-tokens.css";
import "./display-view.css";

export interface DisplayViewProps {
  state: RouletteState;
  rules: RouletteRules;
  table: TableMeta;
  bets: BetsView;
  layout: LayoutPreset;
}

function historySlice(state: RouletteState, rules: RouletteRules) {
  return [...state.history].slice(-rules.historyLength).reverse();
}

function renderHistoryChip(pocket: Pocket | null, rules: RouletteRules, key: string) {
  if (pocket === null) {
    return (
      <NumberDisc
        key={key}
        value="—"
        tone="void"
        class="display-view__chip display-view__chip--void"
        testId="history-void"
      />
    );
  }
  const color = pocketColorClass(pocket, rules);
  return (
    <NumberDisc
      key={key}
      value={formatPocket(pocket)}
      tone={color}
      class={`display-view__chip display-view__chip--${color}`}
      testId={`history-chip-${formatPocket(pocket)}`}
    />
  );
}

function HotColdPanel({
  title,
  pockets,
  counts,
  rules,
}: {
  title: string;
  pockets: Pocket[];
  counts: Record<string, number>;
  rules: RouletteRules;
}) {
  return (
    <div class="display-view__hotcold-panel">
      <div class="display-view__hotcold-title">{title}</div>
      {pockets.map((p) => (
        <div
          key={String(p)}
          class="display-view__hotcold-row"
          data-testid={`${title.toLowerCase()}-${pocketKey(p)}`}
        >
          <NumberDisc
            value={formatPocket(p)}
            tone={pocketColorClass(p, rules)}
            class="display-view__hotcold-disc"
          />
          <span class="display-view__hotcold-count">×{counts[pocketKey(p)] ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

interface PercentCell {
  label: string;
  value: number;
  tone?: "red" | "black" | "green";
}

/** The percentage board, one row per group: colour, parity, range, dozens, columns. */
function percentGroups(state: RouletteState): PercentCell[][] {
  const p = state.percentages;
  return [
    [
      { label: "RED", value: p.red, tone: "red" },
      { label: "BLACK", value: p.black, tone: "black" },
      { label: "GREEN", value: p.green, tone: "green" },
    ],
    [
      { label: "ODD", value: p.odd },
      { label: "EVEN", value: p.even },
    ],
    [
      { label: "LOW", value: p.low },
      { label: "HIGH", value: p.high },
    ],
    [
      { label: "1st 12", value: p.dozen[0] },
      { label: "2nd 12", value: p.dozen[1] },
      { label: "3rd 12", value: p.dozen[2] },
    ],
    [
      { label: "COL 1", value: p.column[0] },
      { label: "COL 2", value: p.column[1] },
      { label: "COL 3", value: p.column[2] },
    ],
  ];
}

export function DisplayView({ state, rules, layout }: DisplayViewProps) {
  const layoutId = layout.id;
  const history = historySlice(state, rules);
  const counted = state.history.filter((r) => r.pocket !== null).length;
  const lastLabel =
    state.lastSpin?.pocket !== null && state.lastSpin?.pocket !== undefined
      ? `${formatPocket(state.lastSpin.pocket)} ${(state.lastSpin.info?.color ?? pocketColorClass(state.lastSpin.pocket, rules)).toUpperCase()}`
      : "—";

  return (
    <div
      class={`roulette-display display-view display-view--${layoutId}`}
      data-testid="display-view"
      data-layout={layoutId}
    >
      <header class="display-view__header">
        <span>Spins {counted}</span>
        <span class="display-view__last">Last {lastLabel}</span>
      </header>

      <div class="display-view__body">
        <aside class="display-view__history-col" data-testid="display-history">
          <div class="display-view__section-label">LAST</div>
          {history.map((spin, i) => renderHistoryChip(spin.pocket, rules, `${spin.pocket}-${i}`))}
        </aside>

        <section class="display-view__wheel-col">
          <WheelGraphic
            rules={rules}
            lastSpin={state.lastSpin}
            counts={state.counts}
            sectorHeat={rules.sectorHeat && layoutId === "wheel-focus"}
          />
        </section>

        <aside class="display-view__stats-col">
          <div class="display-view__hotcold">
            <HotColdPanel title="HOT" pockets={state.hot} counts={state.counts} rules={rules} />
            <HotColdPanel title="COLD" pockets={state.cold} counts={state.counts} rules={rules} />
          </div>

          <div class="display-view__percentages" data-testid="display-percentages">
            {percentGroups(state).map((group) => (
              <dl key={group[0]!.label} class="display-view__pct-row">
                {group.map((cell) => (
                  <div
                    key={cell.label}
                    class={`display-view__pct${cell.tone ? ` display-view__pct--${cell.tone}` : ""}`}
                  >
                    <dt>{cell.label}</dt>
                    <dd>{cell.value}%</dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
