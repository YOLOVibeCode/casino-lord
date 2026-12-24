/**
 * Calls onFrame with the time since the first frame on every animation frame until
 * durationMs has passed, then onEnd. Effects place things from the elapsed time, never by
 * counting frames, so they move at the same speed on 60 Hz and 120 Hz screens.
 * Returns a function that stops it.
 */
export function runFrames(
  durationMs: number,
  onFrame: (elapsedMs: number) => void,
  onEnd?: () => void,
): () => void {
  let start: number | null = null;
  let frame = 0;
  const tick = (now: number): void => {
    start ??= now;
    const elapsed = now - start;
    if (elapsed >= durationMs) {
      onEnd?.();
      return;
    }
    onFrame(elapsed);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
