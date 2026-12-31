import type { ComposedState, TableEvent, TableMeta } from "@casino-lord/core";
import { getCurrentSeriesResults, getSeriesNumber } from "@casino-lord/core";

export function currentSeriesStartedAt(events: TableEvent[]): string {
  const starts = events.filter((e) => e.type === "SERIES_STARTED");
  const last = starts[starts.length - 1];
  return last?.at ?? new Date(0).toISOString();
}

export function currentSeriesCommit(events: readonly TableEvent[]): string | null {
  const starts = events.filter((e) => e.type === "SERIES_STARTED");
  const last = starts[starts.length - 1];
  if (last?.type === "SERIES_STARTED" && last.commit) {
    return last.commit;
  }
  return null;
}

export function buildTableMeta(composed: ComposedState<unknown>): TableMeta {
  const resultCount = getCurrentSeriesResults(composed.platform).length;

  return {
    code: composed.platform.code,
    game: composed.platform.game,
    seriesNumber: getSeriesNumber(composed.platform),
    resultIndex: resultCount + 1,
    participation: composed.platform.participation,
    playerCount: composed.platform.players.filter((p) => p.status === "active").length,
  };
}
