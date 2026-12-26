import { Icon } from "@casino-lord/ui";
import type { RollBadgeKind } from "./dice-display.js";

const BADGE_NAMES: Record<RollBadgeKind, string> = {
  H: "Hard way",
  N: "Natural",
  C: "Craps",
  made: "Point made",
  out: "Seven out",
};

/** A roll's badge in the history: a letter, or an icon for point made / seven out. */
export function RollBadge({ kind, class: extraClass }: { kind: RollBadgeKind; class?: string }) {
  if (kind === "made" || kind === "out") {
    return (
      <span class={extraClass}>
        <Icon name={kind === "made" ? "check" : "ban"} label={BADGE_NAMES[kind]} />
      </span>
    );
  }
  return (
    <span class={extraClass} title={BADGE_NAMES[kind]}>
      {kind}
    </span>
  );
}
