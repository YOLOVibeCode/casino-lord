import type { ComposedState } from "@casino-lord/core";
import { getSeriesNumber } from "@casino-lord/core";

export function resultCountFromState<State>(state: State): number {
  const results = (state as { results?: unknown[] }).results;
  return Array.isArray(results) ? results.length : 0;
}

export function buildTableMeta(composed: ComposedState<unknown>): {
  seriesNumber: number;
  resultCount: number;
} {
  return {
    seriesNumber: getSeriesNumber(composed.platform),
    resultCount: resultCountFromState(composed.module),
  };
}
