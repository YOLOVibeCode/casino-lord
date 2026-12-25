import { useEffect, useRef, useState } from "preact/hooks";

/** Empty columns kept after the newest one once a road outgrows its box. */
export const ROAD_MARGIN_COLS = 2;

/**
 * Columns to draw. A casino board shows its whole empty grid from the first hand, so a
 * road fills the width of its box; once the road outgrows the box it draws two empty
 * columns after the newest, which the scroll keeps in view (SPEC-BACCARAT §4: "the newest
 * column stays visible with a two-column right margin"). `boxCols` is how many cells fit
 * across the box, 0 until it has been measured.
 */
export function roadColumns(dataCols: number, boxCols: number): number {
  if (boxCols <= 0) return Math.max(dataCols, 1);
  return Math.max(dataCols + ROAD_MARGIN_COLS, boxCols);
}

/**
 * Sizes a road to its box and keeps the newest columns in view. The cell size is read from
 * the drawn road (its height over its rows), so it is right at any scale and in Fit mode,
 * and the box is measured again whenever it changes size.
 */
export function useRoadScroll(
  dataCols: number,
  rows: number,
): { ref: (el: HTMLDivElement | null) => void; cols: number } {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [boxCols, setBoxCols] = useState(0);
  const cols = roadColumns(dataCols, boxCols);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const svg = el.querySelector("svg");
      const cellPx = svg && rows > 0 ? svg.getBoundingClientRect().height / rows : 0;
      // A hair of tolerance, so a box exactly N cells wide counts as N.
      const next = cellPx > 0 ? Math.floor(el.clientWidth / cellPx + 0.01) : 0;
      setBoxCols((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [rows]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
  }, [cols]);

  return {
    ref: (el: HTMLDivElement | null) => {
      containerRef.current = el;
    },
    cols,
  };
}
