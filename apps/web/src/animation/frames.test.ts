import { afterEach, describe, expect, it, vi } from "vitest";
import { runFrames } from "./frames.js";

describe("runFrames", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports time since the first frame and ends once the duration has passed", () => {
    const queue: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => queue.push(cb));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const seen: number[] = [];
    const onEnd = vi.fn();
    runFrames(100, (ms) => seen.push(ms), onEnd);

    // A 120 Hz screen: frames every ~8 ms, starting at an arbitrary clock time.
    for (const t of [5000, 5008, 5017, 5050, 5101]) queue.shift()!(t);

    expect(seen).toEqual([0, 8, 17, 50]);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(queue).toHaveLength(0);
  });

  it("stops when cancelled", () => {
    const cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", () => 42);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const stop = runFrames(100, () => undefined);
    stop();
    expect(cancel).toHaveBeenCalledWith(42);
  });
});
