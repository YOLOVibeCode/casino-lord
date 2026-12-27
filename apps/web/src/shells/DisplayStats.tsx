import type { StatRow } from "@casino-lord/core";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { formatBoardLabel } from "../i18n/board-labels.js";
import type { BoardLanguage } from "../settings/device-settings.js";

/** Most rows the rotating panel shows at once, and how long each set shows. */
export const STATS_PAGE_SIZE = 4;
export const STATS_ROTATE_MS = 6000;

/**
 * Headline stats become tiles; the rest rotate. A game that marks no key stats shows its
 * first four as tiles, so every game gets the same board.
 */
export function splitStats(rows: StatRow[]): { tiles: StatRow[]; more: StatRow[] } {
  const keyed = rows.filter((row) => row.key);
  if (keyed.length > 0) return { tiles: keyed, more: rows.filter((row) => !row.key) };
  return { tiles: rows.slice(0, 4), more: rows.slice(4) };
}

/** A value too long for a half-width tile spans the column at a smaller size. */
export function isWideValue(value: string | number): boolean {
  return String(value).length > 4;
}

interface StatsProps {
  rows: StatRow[];
  language: BoardLanguage;
}

/** The headline stats as big tiles. Hidden from screen readers, which get AllStats. */
export function StatTiles({ rows, language }: StatsProps) {
  if (rows.length === 0) return null;
  return (
    <div class="display-stats__tiles" data-testid="stat-tiles" aria-hidden="true">
      {rows.map((row) => (
        <div
          key={row.label}
          class={`display-stats__tile${isWideValue(row.value) ? " display-stats__tile--wide" : ""}`}
          data-stat={row.label}
        >
          <span class="display-stats__tile-value">{row.value}</span>
          <span class="display-stats__tile-label">{formatBoardLabel(row.label, language)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The other stats, a few at a time, changing every few seconds so all of them are shown
 * in turn. Up to STATS_PAGE_SIZE rows are drawn; rows the panel has no room for are
 * hidden by CSS and come up next, so a short column shows fewer rows per turn instead of
 * cutting one in half. The page fades in (an instant swap under reduced motion, in CSS).
 */
export function RotatingStats({
  rows,
  language,
  intervalMs = STATS_ROTATE_MS,
}: StatsProps & { intervalMs?: number }) {
  const total = rows.length;
  const [start, setStart] = useState(0);
  const [fit, setFit] = useState(STATS_PAGE_SIZE);
  const listRef = useRef<HTMLDListElement>(null);
  const first = total === 0 ? 0 : start % total;
  const shown = rows.slice(first, first + STATS_PAGE_SIZE);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const box = list.getBoundingClientRect();
      // Not laid out (hidden, or a test DOM): keep showing whole pages.
      if (box.height === 0 && box.width === 0) return;
      let count = 0;
      for (const row of Array.from(list.children)) {
        const r = row.getBoundingClientRect();
        if (r.right > box.right + 1 || r.bottom > box.bottom + 1) break;
        count += 1;
      }
      setFit(count);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [first, total]);

  const step = Math.max(1, Math.min(fit, shown.length));
  useEffect(() => {
    if (total <= step) return;
    const id = setInterval(
      () => setStart((s) => ((s % total) + step >= total ? 0 : (s % total) + step)),
      intervalMs,
    );
    return () => clearInterval(id);
  }, [total, step, intervalMs]);

  if (total === 0) return null;
  // Pages hold as many rows as fit, so they differ: count rows, not pages.
  const last = first + step;
  const range = step > 1 ? `${first + 1}–${last}` : `${last}`;
  return (
    <section
      class={`display-stats__more${fit === 0 ? " display-stats__more--empty" : ""}`}
      data-testid="stat-rotator"
      aria-hidden="true"
    >
      <h3 class="display-stats__title">
        <span>MORE STATS</span>
        {total > step && (
          <span class="display-stats__page">
            {range}/{total}
          </span>
        )}
      </h3>
      <dl class="display-stats__list" key={first} ref={listRef}>
        {shown.map((row) => (
          <div key={row.label} class="display-stats__row" data-stat={row.label}>
            <dt>{formatBoardLabel(row.label, language)}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Every stat at once, visually hidden: what screen readers (and tests) read. */
export function AllStats({ rows, language }: StatsProps) {
  return (
    <dl class="display-shell__stats" data-testid="display-stats">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{formatBoardLabel(row.label, language)}:</dt> <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
