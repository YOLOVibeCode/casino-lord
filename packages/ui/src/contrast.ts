/** WCAG relative luminance of a #rgb or #rrggbb colour; null when it is not one. */
export function relativeLuminance(hex: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRatio(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const DARK_TEXT = "#111318";
const LIGHT_TEXT = "#ffffff";

/** Near-black or white, whichever reads better on the given background. */
export function readableTextOn(background: string): string {
  const bg = relativeLuminance(background);
  if (bg === null) return LIGHT_TEXT;
  const dark = relativeLuminance(DARK_TEXT)!;
  return contrastRatio(bg, dark) > contrastRatio(bg, 1) ? DARK_TEXT : LIGHT_TEXT;
}
