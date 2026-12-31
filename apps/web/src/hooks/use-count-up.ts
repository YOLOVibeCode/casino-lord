import { useEffect, useRef, useState } from "preact/hooks";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useCountUp(value: number, durationMs = 400): number {
  const reducedMotion = prefersReducedMotion();
  const [display, setDisplay] = useState(value);
  /** What is on the screen, which is where the next count starts, also from halfway. */
  const shownRef = useRef(value);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const show = (next: number) => {
      shownRef.current = next;
      setDisplay(next);
    };
    if (reducedMotion) {
      show(value);
      return;
    }

    const from = shownRef.current;
    if (from === value) return;

    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      show(Math.round(from + (value - from) * t));
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [value, durationMs, reducedMotion]);

  return reducedMotion ? value : display;
}
