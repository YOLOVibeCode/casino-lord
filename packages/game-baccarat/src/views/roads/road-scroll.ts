import { useEffect, useRef } from "preact/hooks";

/**
 * Keeps the newest columns of a road in view: scrolls to the right end, leaving two
 * columns of margin. Cell size is read from the drawn road, so it is right at any scale.
 */
export function useRoadScroll(cols: number): { ref: (el: HTMLDivElement | null) => void } {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const cellPx = cols > 0 ? el.scrollWidth / cols : 0;
    el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth - cellPx * 2);
  }, [cols]);

  return {
    ref: (el: HTMLDivElement | null) => {
      containerRef.current = el;
    },
  };
}
