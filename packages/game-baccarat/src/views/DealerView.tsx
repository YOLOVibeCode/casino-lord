import { CardPicker, OutcomeChips, PlayingCard } from "@casino-lord/ui";
import type { Emit, ResultEnvelope, TableMeta } from "@casino-lord/core";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { cardValue } from "../cards.js";
import { evaluateHand } from "../engine.js";
import type { BaccaratRules } from "../rules.js";
import type { BaccaratState } from "../state.js";
import type { BaccaratResult, Card, Outcome, Rank, SlotId, Suit } from "../types.js";
import { MiniBigRoad } from "./MiniBigRoad.js";
import "./dealer-view.css";

const PLAYER_SLOTS: SlotId[] = ["P1", "P2", "P3"];
const BANKER_SLOTS: SlotId[] = ["B1", "B2", "B3"];
const DEAL_ORDER: SlotId[] = ["P1", "B1", "P2", "B2", "P3", "B3"];

const QUICK_CHIPS = [
  { id: "P", label: "P", color: "#2563eb", ariaLabel: "Quick entry Player win" },
  { id: "B", label: "B", color: "#e5322d", ariaLabel: "Quick entry Banker win" },
  { id: "T", label: "T", color: "#16a34a", ariaLabel: "Quick entry Tie" },
];

const SUIT_NAMES: Record<Suit, string> = {
  S: "spades",
  H: "hearts",
  D: "diamonds",
  C: "clubs",
};

const RANK_NAMES: Partial<Record<Rank, string>> = {
  A: "Ace",
  J: "Jack",
  Q: "Queen",
  K: "King",
};

function isRedSuit(suit: Suit | null): boolean {
  return suit === "H" || suit === "D";
}

function slotTitle(slot: SlotId): string {
  const side = slot.startsWith("P") ? "Player" : "Banker";
  const num = slot[1];
  return `${side} · Card ${num}`;
}

function isThirdCardSlot(slot: SlotId): boolean {
  return slot === "P3" || slot === "B3";
}

function formatCardContents(card: Card): string {
  const rank = RANK_NAMES[card.rank] ?? card.rank;
  if (!card.suit) return rank;
  return `${rank} of ${SUIT_NAMES[card.suit]}`;
}

function slotAriaLabel(
  slot: SlotId,
  card: Card | undefined,
  opts: { enabled: boolean; isNext: boolean; isDraw: boolean },
): string {
  const side = slot.startsWith("P") ? "Player" : "Banker";
  const num = slot[1];
  const parts = [`${side} card ${num}`, card ? formatCardContents(card) : "empty"];
  if (opts.isDraw) parts.push("draw required");
  if (opts.isNext) parts.push("next");
  if (!opts.enabled && !card) parts.push("not allowed by rules");
  return parts.join(", ");
}

export interface DealerEditMode {
  envelope: ResultEnvelope<BaccaratResult>;
  onConfirm: (result: BaccaratResult) => void;
  onQuickEdit: (result: BaccaratResult) => void;
}

export interface DealerViewProps {
  state: BaccaratState;
  rules: BaccaratRules;
  table: TableMeta;
  emit: Emit;
  record: (result: BaccaratResult, opts: { quick: boolean }) => void;
  autoAdvance?: boolean;
  expressMode?: boolean;
  haptics?: boolean;
  editMode?: DealerEditMode;
}

function tapHaptic(enabled: boolean): void {
  if (enabled && typeof navigator.vibrate === "function") {
    navigator.vibrate(10);
  }
}

function lastFilledSlot(slots: Partial<Record<SlotId, Card>>): SlotId | null {
  let last: SlotId | null = null;
  for (const slot of DEAL_ORDER) {
    if (slots[slot]) last = slot;
  }
  return last;
}

export function DealerView({
  state,
  rules,
  table,
  emit,
  record,
  autoAdvance = true,
  expressMode = true,
  haptics = false,
  editMode,
}: DealerViewProps) {
  const { handState, liveSlots } = state;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSlot, setPickerSlot] = useState<SlotId | null>(null);
  const [pairMenuOutcome, setPairMenuOutcome] = useState<Outcome | null>(null);
  const [stickySuit, setStickySuit] = useState<Suit | null>(null);
  const prevResultsCountRef = useRef(state.results.length);
  const editLoadedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!editMode) {
      editLoadedRef.current = null;
      return;
    }
    if (editLoadedRef.current === editMode.envelope.id) return;
    editLoadedRef.current = editMode.envelope.id;
    const cards = editMode.envelope.data.cards;
    if (cards && Object.keys(cards).length > 0) {
      emit({
        type: "LIVE_INPUT",
        payload: { slots: cards },
        source: "dealer",
      } as Parameters<Emit>[0]);
    } else {
      emit({
        type: "LIVE_INPUT",
        payload: { slots: {} },
        source: "dealer",
      } as Parameters<Emit>[0]);
    }
  }, [editMode, emit]);

  const openPicker = useCallback((slot: SlotId) => {
    setPickerSlot(slot);
    setPickerOpen(true);
  }, []);

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    setPickerSlot(null);
  }, []);

  const emitSlots = useCallback(
    (slots: Partial<Record<SlotId, Card>>) => {
      emit({
        type: "LIVE_INPUT",
        payload: { slots },
        source: "dealer",
      } as Parameters<Emit>[0]);
    },
    [emit],
  );

  const handleUndoLast = useCallback(() => {
    const last = lastFilledSlot(liveSlots);
    if (!last) return;
    tapHaptic(haptics);
    const next = { ...liveSlots };
    delete next[last];
    emitSlots(next);
    openPicker(last);
  }, [liveSlots, emitSlots, openPicker, haptics]);

  const handleCommit = useCallback(
    (card: { rank: string; suit: string | null }) => {
      if (!pickerSlot) return;
      if (card.suit) setStickySuit(card.suit as Suit);
      const next = {
        ...liveSlots,
        [pickerSlot]: { rank: card.rank, suit: card.suit as Suit | null },
      };
      emitSlots(next);
      closePicker();

      if (autoAdvance) {
        const derived = evaluateHand(next, rules);
        if (derived.nextSlot) {
          setTimeout(() => openPicker(derived.nextSlot!), 0);
        }
      }
    },
    [pickerSlot, liveSlots, emitSlots, closePicker, autoAdvance, rules, openPicker],
  );

  const handleRemove = useCallback(() => {
    if (!pickerSlot) return;
    const next = { ...liveSlots };
    delete next[pickerSlot];
    emitSlots(next);
    closePicker();
  }, [pickerSlot, liveSlots, emitSlots, closePicker]);

  const playersBet = table.participation.playerMode === "on";
  useEffect(() => {
    if (editMode) return;
    const prev = prevResultsCountRef.current;
    const curr = state.results.length;
    prevResultsCountRef.current = curr;

    // After a carded hand, auto-advance opens the picker for P1 (SPEC-BACCARAT §3.4), but
    // not where players bet: there the next step is the betting round, and the picker would
    // cover the dealer's betting controls. A tap on a slot opens it any time.
    if (autoAdvance && curr > prev && !playersBet) {
      const lastResult = state.results[curr - 1];
      if (lastResult?.data.cards !== null) {
        setTimeout(() => openPicker("P1"), 0);
      }
    }
  }, [state.results.length, state.results, autoAdvance, openPicker, editMode, playersBet]);

  const submitQuickResult = useCallback(
    (outcome: Outcome, playerPair: boolean, bankerPair: boolean) => {
      const result: BaccaratResult = {
        cards: null,
        outcome,
        playerTotal: null,
        bankerTotal: null,
        playerPair,
        bankerPair,
        natural: false,
      };
      if (editMode) {
        editMode.onQuickEdit(result);
        return;
      }
      record(result, { quick: true });
    },
    [editMode, record],
  );

  const handleQuickTap = useCallback(
    (id: string) => {
      submitQuickResult(id as Outcome, false, false);
    },
    [submitQuickResult],
  );

  const activateQuickEntry = useCallback(
    (id: string) => {
      closePicker();
      handleQuickTap(id);
    },
    [closePicker, handleQuickTap],
  );

  const handleQuickLongPress = useCallback((id: string) => {
    setPairMenuOutcome(id as Outcome);
  }, []);

  const handlePairRecord = useCallback(
    (playerPair: boolean, bankerPair: boolean) => {
      if (!pairMenuOutcome) return;
      submitQuickResult(pairMenuOutcome, playerPair, bankerPair);
      setPairMenuOutcome(null);
    },
    [pairMenuOutcome, submitQuickResult],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      if (key === "P" || key === "B" || key === "T") {
        e.preventDefault();
        activateQuickEntry(key);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [activateQuickEntry]);

  const slotError = (slot: SlotId): string | undefined =>
    handState.errors.find((err) => err.slot === slot)?.message;

  const renderSlot = (slot: SlotId) => {
    const card = liveSlots[slot];
    const enabled = handState.enabledSlots.includes(slot);
    const isNext = handState.nextSlot === slot;
    const isDraw = isThirdCardSlot(slot) && enabled && !card;
    const error = slotError(slot);
    const classes = [
      "dealer-view__slot",
      card ? "" : "dealer-view__slot--empty",
      isNext ? "dealer-view__slot--pulse" : "",
      !enabled ? "dealer-view__slot--disabled" : "",
      isDraw ? "dealer-view__slot--draw" : "",
      error ? "dealer-view__slot--error" : "",
      card && isRedSuit(card.suit) ? "dealer-view__slot--red" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button
        key={slot}
        type="button"
        class={classes}
        data-testid={`slot-${slot}`}
        aria-label={slotAriaLabel(slot, card, { enabled, isNext, isDraw })}
        disabled={!enabled}
        onClick={() => enabled && openPicker(slot)}
      >
        {isDraw && <span class="dealer-view__draw-badge">DRAW</span>}
        {card ? (
          <>
            <PlayingCard rank={card.rank} suit={card.suit} size="md" />
            <span class="dealer-view__slot-value">{cardValue(card.rank)}</span>
          </>
        ) : (
          <PlayingCard empty size="md" />
        )}
        {error && <span class="dealer-view__error-msg">{error}</span>}
      </button>
    );
  };

  const duplicateWarning = handState.warnings[0];
  const shoeBlocked = handState.errors.find((err) => err.message.includes("Shoe limit"))?.message;

  return (
    <div class="dealer-view" data-testid="dealer-view">
      <div class="dealer-view__columns">
        <div class="dealer-view__column">
          <span class="dealer-view__side-label">PLAYER</span>
          <div class="dealer-view__slots">{PLAYER_SLOTS.map(renderSlot)}</div>
          {handState.playerTotal !== null && (
            <span class="dealer-view__total" data-testid="player-total">
              Total {handState.playerTotal}
            </span>
          )}
        </div>
        <div class="dealer-view__column">
          <span class="dealer-view__side-label">BANKER</span>
          <div class="dealer-view__slots">{BANKER_SLOTS.map(renderSlot)}</div>
          {handState.bankerTotal !== null && (
            <span class="dealer-view__total" data-testid="banker-total">
              Total {handState.bankerTotal}
            </span>
          )}
        </div>
      </div>

      <div class="dealer-view__hint" aria-live="polite" data-testid="hand-hint">
        {handState.hint}
      </div>

      <MiniBigRoad grid={state.roads.bigRoad} />

      <div class="dealer-view__quick-entry">
        <OutcomeChips
          chips={QUICK_CHIPS}
          onTap={activateQuickEntry}
          onLongPress={handleQuickLongPress}
        />
        {pairMenuOutcome && (
          <div class="dealer-view__pair-menu" data-testid="pair-menu">
            <button
              type="button"
              class="dealer-view__pair-btn"
              onClick={() => handlePairRecord(true, false)}
            >
              P pair
            </button>
            <button
              type="button"
              class="dealer-view__pair-btn"
              onClick={() => handlePairRecord(false, true)}
            >
              B pair
            </button>
            <button
              type="button"
              class="dealer-view__pair-btn"
              onClick={() => handlePairRecord(true, true)}
            >
              Both pairs
            </button>
            <button
              type="button"
              class="dealer-view__pair-btn"
              onClick={() => setPairMenuOutcome(null)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      <CardPicker
        key={pickerSlot ?? "closed"}
        open={pickerOpen && pickerSlot !== null}
        title={pickerSlot ? slotTitle(pickerSlot) : ""}
        initialCard={pickerSlot ? (liveSlots[pickerSlot] ?? null) : null}
        expressMode={expressMode}
        suitRequired={rules.suitRequired}
        valueOf={(rank: string) => cardValue(rank as Rank)}
        {...(duplicateWarning ? { duplicateWarning } : {})}
        {...(shoeBlocked ? { blocked: shoeBlocked } : {})}
        stickySuit={stickySuit}
        onStickySuitChange={(suit) => setStickySuit(suit as Suit | null)}
        onCommit={handleCommit}
        onRemove={handleRemove}
        {...(Object.keys(liveSlots).length > 0 ? { onUndoLast: handleUndoLast } : {})}
        onClose={closePicker}
        haptics={haptics}
      />
    </div>
  );
}
