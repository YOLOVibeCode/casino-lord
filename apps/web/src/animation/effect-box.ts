import type { RefObject } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";
import type { EffectBox } from "./sparks.js";

const PX = /^\s*(-?\d*\.?\d+)px\s*$/;

/**
 * Measures the box an effect draws in, and reads its size unit from `--anim-u` (a
 * registered length, so it computes to px). Where that can't be read (an old browser),
 * the unit is 1% of the box's short side. Null until the box has a size.
 */
export function readEffectBox(el: Element): EffectBox | null {
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const match = PX.exec(getComputedStyle(el).getPropertyValue("--anim-u"));
  const unit = match ? Number(match[1]) : Math.min(rect.width, rect.height) / 100;
  return { width: rect.width, height: rect.height, unit };
}

/** The effect's box, measured before the first paint. */
export function useEffectBox(ref: RefObject<Element>): EffectBox | null {
  const [box, setBox] = useState<EffectBox | null>(null);
  useLayoutEffect(() => {
    if (ref.current) setBox(readEffectBox(ref.current));
  }, []);
  return box;
}
