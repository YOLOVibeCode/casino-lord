import {
  getClosedRound,
  getCurrentSeriesResults,
  type ComposedState,
  type ResultEnvelope,
} from "@casino-lord/core";

export function buildResultEnvelope(
  composed: ComposedState<unknown>,
  result: unknown,
  opts: { quick: boolean; id: string; now: string },
): ResultEnvelope<unknown> {
  const closedRound = getClosedRound(composed.platform);
  return {
    id: opts.id,
    index: getCurrentSeriesResults(composed.platform).length,
    recordedAt: opts.now,
    quick: opts.quick,
    source: "physical",
    by: "dealer",
    data: result,
    ...(closedRound ? { roundId: closedRound.id } : {}),
  };
}

/**
 * Envelopes for an imported series, numbered on from the current one. They belong to no
 * betting round, so importing never settles the bets on the table.
 */
export function buildImportEnvelopes(
  composed: ComposedState<unknown>,
  results: readonly unknown[],
  opts: { id: () => string; now: () => string },
): ResultEnvelope<unknown>[] {
  const first = getCurrentSeriesResults(composed.platform).length;
  return results.map((data, i) => ({
    id: opts.id(),
    index: first + i,
    recordedAt: opts.now(),
    quick: true,
    source: "physical",
    by: "dealer",
    data,
  }));
}
