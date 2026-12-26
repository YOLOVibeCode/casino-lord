import { describe, expect, it } from "vitest";
import { burstField, confettiField, sparkAt, sparkCount, type EffectBox } from "./sparks.js";

const HD: EffectBox = { width: 1920, height: 1080, unit: 10.8 };
const UHD: EffectBox = { width: 3840, height: 2160, unit: 21.6 };

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe("sparks", () => {
  it("caps the spark count", () => {
    expect(sparkCount(1)).toBe(20);
    expect(sparkCount(3)).toBe(60);
  });

  it("places a spark from elapsed time, not frame count", () => {
    const [spark] = burstField(HD, 2, { x: 100, y: 200 }).sparks;
    // Half a second later the spark is half its per-second speed away, however many frames ran.
    const p = sparkAt(spark!, 500);
    expect(p.x).toBeCloseTo(100 + spark!.vx * 0.5);
    expect(p.y).toBeCloseTo(200 + spark!.vy * 0.5);
    expect(sparkAt(spark!, 0)).toEqual({ x: 100, y: 200, angle: 0 });
  });

  it("bursts from the centre when there is no anchor", () => {
    const { sparks } = burstField(HD, 1);
    expect(sparks.every((s) => s.x0 === 960 && s.y0 === 540)).toBe(true);
  });

  it("is exactly twice as big and fast on a 4K board as on 1080p", () => {
    const hd = burstField(HD, 2);
    const uhd = burstField(UHD, 2);
    expect(uhd.width / hd.width).toBeCloseTo(2);
    const speed = (s: { vx: number; vy: number }) => Math.hypot(s.vx, s.vy);
    expect(speed(uhd.sparks[0]!) / speed(hd.sparks[0]!)).toBeCloseTo(2);

    const c1 = confettiField(HD, 2, undefined, seeded(7));
    const c2 = confettiField(UHD, 2, undefined, seeded(7));
    expect(c2.width / c1.width).toBeCloseTo(2);
    expect(c2.sparks[3]!.vy / c1.sparks[3]!.vy).toBeCloseTo(2);
  });

  it("drops confetti from a fifth of the way down, spinning", () => {
    const { sparks } = confettiField(HD, 1, undefined, seeded(3));
    expect(sparks.every((s) => s.y0 === 1080 * 0.2 && s.vy > 0)).toBe(true);
    const later = sparkAt(sparks[0]!, 1000);
    expect(later.angle - sparks[0]!.angle0).toBeCloseTo(172);
  });
});
