import { useLayoutEffect } from "preact/hooks";
import type { RefObject } from "preact";

/** The CSS variable toasts and the update pill read to stay clear of a shell's bottom bars. */
export const BOTTOM_INSET_VAR = "--ui-bottom-inset";

/**
 * How far up from the bottom of the screen the given bars reach: the distance from the
 * highest top edge among them to the bottom of the viewport. Bars narrower than 60% of
 * the screen are side columns (landscape phones), not bottom bars, and are skipped.
 */
export function bottomInset(
  rects: readonly Pick<DOMRect, "top" | "width">[],
  viewport: { width: number; height: number },
): number {
  let top = viewport.height;
  for (const r of rects) {
    if (r.width >= viewport.width * 0.6) top = Math.min(top, r.top);
  }
  return Math.max(0, Math.ceil(viewport.height - top));
}

/**
 * Publishes the height of a shell's bottom bars as --ui-bottom-inset on the root element,
 * so toasts appear above Undo/Confirm and the chip tray instead of covering them.
 */
export function useBottomInset(refs: readonly RefObject<HTMLElement>[], key?: unknown): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const update = () => {
      const rects = refs.flatMap((r) => (r.current ? [r.current.getBoundingClientRect()] : []));
      const inset = bottomInset(rects, { width: window.innerWidth, height: window.innerHeight });
      root.style.setProperty(BOTTOM_INSET_VAR, `${inset}px`);
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    for (const r of refs) if (r.current) observer?.observe(r.current);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty(BOTTOM_INSET_VAR);
    };
    // The refs are stable objects; `key` changes when the bars mount or unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
