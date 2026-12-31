/** Where everything in a callout goes, in the overlay's own px. Every size follows the box. */
export interface CalloutWord {
  text: string;
  /** Centre of the word, and the width it is drawn at. */
  x: number;
  y: number;
  width: number;
}

export interface CalloutLayout {
  words: CalloutWord[];
  fontSize: number;
  /** The marquee the words stand on: across the whole box, around its middle. */
  band: { top: number; height: number };
  /** Reaches every corner from the middle. */
  radius: number;
}

/** Heavy capitals are about this wide, as a share of their size. */
const LETTER = 0.72;
const SPACE = 0.34;
const LINE = 1.08;

const lineWidth = (words: readonly string[]): number =>
  words.reduce((sum, w) => sum + w.length * LETTER, 0) + (words.length - 1) * SPACE;

/** Splits the words over two lines as evenly as they go. */
function twoLines(words: readonly string[]): string[][] {
  let best: string[][] = [[...words]];
  let widest = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i), words.slice(i)];
    const width = Math.max(...lines.map(lineWidth));
    if (width < widest) [best, widest] = [lines, width];
  }
  return best;
}

/**
 * One line on a board that is wider than high, two on a phone held upright, as big as fits.
 */
export function layoutCallout(text: string, width: number, height: number): CalloutLayout {
  const all = text.split(/\s+/).filter(Boolean);
  const lines = width >= height ? [all] : twoLines(all);
  const widest = Math.max(...lines.map(lineWidth), 1);
  const fontSize = Math.min((width * 0.86) / widest, (height * 0.26) / lines.length);
  const lineHeight = fontSize * LINE;
  const words = lines.flatMap((line, row) => {
    const y = height / 2 + (row - (lines.length - 1) / 2) * lineHeight;
    let left = (width - lineWidth(line) * fontSize) / 2;
    return line.map((word) => {
      const wordWidth = word.length * LETTER * fontSize;
      const placed = { text: word, x: left + wordWidth / 2, y, width: wordWidth };
      left += wordWidth + SPACE * fontSize;
      return placed;
    });
  });
  const bandHeight = lines.length * lineHeight + fontSize * 0.75;
  return {
    words,
    fontSize,
    band: { top: (height - bandHeight) / 2, height: bandHeight },
    radius: Math.hypot(width, height) / 2,
  };
}
