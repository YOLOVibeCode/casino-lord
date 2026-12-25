import type { Point } from "./measure-path.js";

/**
 * The box an effect draws in, in CSS px, and its size unit (`--anim-u` in px: the TV's
 * --u on the display, half the root font on phones). Every size and speed below is a
 * multiple of the unit, so an effect is twice as big on a 4K board as on 1080p.
 */
export interface EffectBox {
  width: number;
  height: number;
  unit: number;
}

export interface Spark {
  x0: number;
  y0: number;
  /** Velocity in px per second. */
  vx: number;
  vy: number;
  /** Rotation at the start, in degrees, and spin in degrees per second. */
  angle0: number;
  spin: number;
}

export interface SparkField {
  sparks: Spark[];
  /** Size of one spark: a disc's diameter, or a confetti strip's length and thickness. */
  width: number;
  height: number;
}

const SPARK_CAP = 60;

export function sparkCount(intensity: 1 | 2 | 3): number {
  return Math.min(SPARK_CAP, 20 * intensity);
}

/** A ring of sparks flying out from the anchor (default: the centre) at an even speed. */
export function burstField(box: EffectBox, intensity: 1 | 2 | 3, anchor?: Point): SparkField {
  const u = box.unit;
  const cx = anchor?.x ?? box.width / 2;
  const cy = anchor?.y ?? box.height / 2;
  const count = sparkCount(intensity);
  const speed = u * (10 + 5 * intensity);
  const sparks = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return { x0: cx, y0: cy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, angle0: 0, spin: 0 };
  });
  const diameter = u * (0.7 + 0.3 * intensity);
  return { sparks, width: diameter, height: diameter };
}

/** Confetti strips falling and spinning from the anchor (default: centred, a fifth down). */
export function confettiField(
  box: EffectBox,
  intensity: 1 | 2 | 3,
  anchor?: Point,
  random: () => number = Math.random,
): SparkField {
  const u = box.unit;
  const ox = anchor?.x ?? box.width / 2;
  const oy = anchor?.y ?? box.height * 0.2;
  const sparks = Array.from({ length: sparkCount(intensity) }, () => ({
    x0: ox + (random() - 0.5) * 5 * u,
    y0: oy,
    vx: (random() - 0.5) * 15 * u,
    vy: (7.5 + random() * 20) * u,
    angle0: random() * 180,
    spin: 172,
  }));
  return { sparks, width: u, height: u * 0.35 };
}

/** Where a spark is after `ms`. Worked out from the time, so speed is the same at 60 or 120 Hz. */
export function sparkAt(spark: Spark, ms: number): { x: number; y: number; angle: number } {
  const t = ms / 1000;
  return {
    x: spark.x0 + spark.vx * t,
    y: spark.y0 + spark.vy * t,
    angle: spark.angle0 + spark.spin * t,
  };
}
