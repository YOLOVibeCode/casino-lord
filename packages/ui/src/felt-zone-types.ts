export interface FeltZoneDef {
  id: string;
  label: string;
  sublabel?: string;
  color: string;
  target: unknown;
  className?: string;
  /** Extra inline style, e.g. custom properties that place the zone in a game's own grid. */
  style?: Record<string, string>;
}
