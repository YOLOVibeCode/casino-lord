import type { TableEvent } from "@casino-lord/core";
import { listSeriesStarts } from "@casino-lord/core";
import { sliceEventsForSeries } from "./series.js";

export interface FairnessResponse {
  seriesNumber: number;
  seriesId: string;
  commit: string | null;
  seed?: string;
  draws: Array<{ from: number; to: number }>;
}

export interface FairnessSeriesSummary {
  number: number;
  seriesId: string;
  commit: string | null;
  seedRevealed: boolean;
}

export interface FairnessListResponse {
  series: FairnessSeriesSummary[];
}

export function listSeriesFairness(events: TableEvent[]): FairnessSeriesSummary[] {
  const starts = listSeriesStarts(events);
  if (starts.length === 0) {
    return [
      {
        number: 1,
        seriesId: "series-1",
        commit: null,
        seedRevealed: false,
      },
    ];
  }

  return starts.map((start, index) => {
    const number = index + 1;
    const slice = sliceEventsForSeries(events, number);
    const end = slice.find((e) => e.type === "SERIES_ENDED");
    return {
      number,
      seriesId: start.event?.seriesId ?? `series-${number}`,
      commit: start.event?.commit ?? null,
      seedRevealed: end?.type === "SERIES_ENDED" && end.seed !== undefined,
    };
  });
}

export function buildFairnessResponse(
  events: TableEvent[],
  seriesNumber: number,
  _tableCode: string,
  seriesId: string,
): FairnessResponse {
  const slice = sliceEventsForSeries(events, seriesNumber);
  const start = slice.find((e) => e.type === "SERIES_STARTED");
  const end = slice.find((e) => e.type === "SERIES_ENDED");
  const commit = start?.type === "SERIES_STARTED" ? (start.commit ?? null) : null;
  const seed = end?.type === "SERIES_ENDED" ? end.seed : undefined;

  const draws: Array<{ from: number; to: number }> = [];
  for (const event of slice) {
    if (event.type === "RESULT_RECORDED" && event.result.rng) {
      draws.push({ from: event.result.rng.from, to: event.result.rng.to });
    }
  }

  return {
    seriesNumber,
    seriesId,
    commit,
    ...(seed !== undefined ? { seed } : {}),
    draws,
  };
}
