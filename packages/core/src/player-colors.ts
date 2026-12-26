/** 12-colour player palette (SPEC.md §22). */
export const PLAYER_COLORS = [
  "#E53935",
  "#FB8C00",
  "#FDD835",
  "#43A047",
  "#00ACC1",
  "#1E88E5",
  "#8E24AA",
  "#D81B60",
  "#6D4C41",
  "#546E7A",
  "#FF7043",
  "#26A69A",
] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];

/** What each palette colour is called on the join screen and to screen readers. */
export const PLAYER_COLOR_NAMES: Record<PlayerColor, string> = {
  "#E53935": "Red",
  "#FB8C00": "Orange",
  "#FDD835": "Yellow",
  "#43A047": "Green",
  "#00ACC1": "Cyan",
  "#1E88E5": "Blue",
  "#8E24AA": "Purple",
  "#D81B60": "Pink",
  "#6D4C41": "Brown",
  "#546E7A": "Slate",
  "#FF7043": "Coral",
  "#26A69A": "Teal",
};

const COLOR_SET = new Set<string>(PLAYER_COLORS);

export function isValidPlayerColor(color: string): color is PlayerColor {
  return COLOR_SET.has(color);
}

export function validatePlayerName(
  raw: string,
): { ok: true; name: string } | { ok: false; error: string } {
  const name = raw.trim();
  if (name.length < 2 || name.length > 16) {
    return { ok: false, error: "name must be 2–16 characters" };
  }
  if (/[<>&]/.test(name)) {
    return { ok: false, error: "name contains invalid characters" };
  }
  return { ok: true, name };
}
