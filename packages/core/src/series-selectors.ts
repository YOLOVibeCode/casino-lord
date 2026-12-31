import type { ResultEnvelope } from "./data-model.js";
import type { PlatformState } from "./platform-state.js";

export function getCurrentSeriesResults(
  platform: PlatformState,
): readonly ResultEnvelope<unknown>[] {
  return platform.currentSeriesResults;
}

/** Which series this is, from 1. */
export function getSeriesNumber(platform: PlatformState): number {
  return Math.max(1, platform.seriesNumber);
}

/**
 * The last result at the table, the one Undo takes back. A result that ended its series (a
 * craps seven-out) is still the last one until the next series has a result of its own.
 */
export function getLastResult(platform: PlatformState): ResultEnvelope<unknown> | null {
  return (
    platform.currentSeriesResults.at(-1) ?? platform.endedSeries.at(-1)?.results.at(-1) ?? null
  );
}
