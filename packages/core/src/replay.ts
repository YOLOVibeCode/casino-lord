import type { GameModule } from "./game-module.js";
import type { TableEvent } from "./events.js";
import type { ResultEnvelope } from "./data-model.js";
import { isPersistedEvent } from "./events.js";
import type { PlatformState } from "./platform-state.js";
import { initialPlatformState } from "./platform-state.js";
import {
  reducePlatform,
  returnRoundBets,
  type PlatformReducerContext,
} from "./platform-reducer.js";
import { stableStringify } from "./platform-state.js";
import { resolveEffectiveRules } from "./merge-settings.js";

export interface ComposedState<State> {
  module: State;
  platform: PlatformState;
}

export interface ReplayOptions {
  code?: string;
  /** When true, apply ephemeral events (e.g. LIVE_INPUT) in the log. Default false for persisted replay. */
  includeEphemeral?: boolean;
}

export function applyEvent<Rules, Result, LiveInput, State, BetTarget, Action>(
  composed: ComposedState<State>,
  event: TableEvent,
  module: GameModule<Rules, Result, LiveInput, State, BetTarget, Action>,
  fallbackRules: Rules,
): ComposedState<State> {
  const effectiveRulesBefore = resolveEffectiveRules(
    fallbackRules,
    composed.platform.settings.rules,
  );
  const moduleBefore = composed.module;

  if (event.type === "SETTINGS_CHANGED") {
    const ctxBefore: PlatformReducerContext<Rules, Result, LiveInput, State, BetTarget, Action> = {
      module,
      rules: effectiveRulesBefore,
      moduleBefore,
      moduleAfter: moduleBefore,
    };
    const platformAfter = reducePlatform(composed.platform, event, ctxBefore);
    const effectiveRulesAfter = resolveEffectiveRules(fallbackRules, platformAfter.settings.rules);
    const moduleAfter = module.reduce(moduleBefore, event, effectiveRulesAfter);
    return { module: moduleAfter, platform: platformAfter };
  }

  const moduleAfter = module.reduce(moduleBefore, event, effectiveRulesBefore);
  const ctx: PlatformReducerContext<Rules, Result, LiveInput, State, BetTarget, Action> = {
    module,
    rules: effectiveRulesBefore,
    moduleBefore,
    moduleAfter,
  };
  const platformAfter = reducePlatform(composed.platform, event, ctx);
  return { module: moduleAfter, platform: platformAfter };
}

function eventsForReplay(events: TableEvent[], includeEphemeral: boolean): TableEvent[] {
  return includeEphemeral ? events : events.filter(isPersistedEvent);
}

/** The results the dealer put right later: as last edited, or deleted. */
interface Corrections {
  edited: ReadonlyMap<string, ResultEnvelope<unknown>>;
  deleted: ReadonlySet<string>;
}

function findCorrections(events: readonly TableEvent[]): Corrections {
  const edited = new Map<string, ResultEnvelope<unknown>>();
  const deleted = new Set<string>();
  for (const event of events) {
    if (event.type === "RESULT_EDITED") edited.set(event.result.id, event.result);
    else if (event.type === "RESULT_DELETED") deleted.add(event.resultId);
  }
  return { edited, deleted };
}

function asCorrected(event: TableEvent, { edited }: Corrections): TableEvent {
  if (event.type !== "RESULT_RECORDED" && event.type !== "RESULT_EDITED") return event;
  const correct = edited.get(event.result.id);
  if (!correct) return event;
  return { ...event, result: { ...event.result, data: correct.data, quick: correct.quick } };
}

/**
 * Applies a result that was deleted later. The game takes it in and out again, which also clears
 * the dealer's entry as recording it did. The round is never settled: its bets go back.
 */
function applyDeletedResult<Rules, Result, LiveInput, State, BetTarget, Action>(
  composed: ComposedState<State>,
  event: Extract<TableEvent, { type: "RESULT_RECORDED" }>,
  module: GameModule<Rules, Result, LiveInput, State, BetTarget, Action>,
  rules: Rules,
): ComposedState<State> {
  const { roundId, ...result } = event.result;
  const recorded = applyEvent(composed, { ...event, result }, module, rules);
  const { module: moduleState, platform } = applyEvent(
    recorded,
    { seq: event.seq, at: event.at, type: "RESULT_DELETED", resultId: result.id },
    module,
    rules,
  );
  return {
    module: moduleState,
    platform: roundId === undefined ? platform : returnRoundBets(platform, roundId, module),
  };
}

/**
 * Rebuilds the table from its log. An edited or deleted result is put right where it was
 * recorded, so everything after it is worked out from the right one: the board, what that round
 * paid, and what every later round paid (SPEC.md §13.2).
 */
export function replay<Rules, Result, LiveInput, State, BetTarget = unknown, Action = never>(
  events: TableEvent[],
  module: GameModule<Rules, Result, LiveInput, State, BetTarget, Action>,
  rules: Rules,
  options: ReplayOptions = {},
): ComposedState<State> {
  const log = eventsForReplay(events, options.includeEphemeral ?? false);
  const corrections = findCorrections(log);
  let composed: ComposedState<State> = {
    module: module.initialState(rules),
    platform: initialPlatformState(),
  };

  for (const event of log) {
    if (event.type === "RESULT_RECORDED" && corrections.deleted.has(event.result.id)) {
      composed = applyDeletedResult(composed, event, module, rules);
      continue;
    }
    composed = applyEvent(composed, asCorrected(event, corrections), module, rules);
    if (event.type === "TABLE_CREATED" && options.code !== undefined) {
      composed = { ...composed, platform: { ...composed.platform, code: options.code } };
    }
  }

  return composed;
}

export { stableStringify };

export function assertReplayDeterministic<Rules, Result, LiveInput, State, BetTarget, Action>(
  events: TableEvent[],
  module: GameModule<Rules, Result, LiveInput, State, BetTarget, Action>,
  rules: Rules,
  options: ReplayOptions = {},
): void {
  const first = stableStringify(replay(events, module, rules, options));
  const second = stableStringify(replay(events, module, rules, options));
  if (first !== second) {
    throw new Error("Replay is not deterministic");
  }
}
