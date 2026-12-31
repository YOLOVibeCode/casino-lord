import type { AnimationStyle } from "@casino-lord/core";
import { createElement } from "preact";
import { useEffect, useMemo, useRef } from "preact/hooks";
import { CalloutSegment } from "./callout-segment.js";
import { ChipsSegment } from "./chips-segment.js";
import { useEffectBox } from "./effect-box.js";
import { runFrames } from "./frames.js";
import type { Point } from "./measure-path.js";
import { SpinSegment } from "./spin-segment.js";
import { burstField, confettiField, sparkAt } from "./sparks.js";
import type { TimelinePhase } from "./scheduler.js";
import "./animation-layer.css";

export interface ActiveSegment {
  id: string;
  style: AnimationStyle;
  color: string;
  intensity: 1 | 2 | 3;
  durationMs: number;
  text?: string;
  anchor?: Point;
  path?: Point[];
  vars?: Record<string, string | number>;
  phase: TimelinePhase;
}

export interface AnimationLayerProps {
  segments: ActiveSegment[];
  onShakeChange?: (active: boolean, durationMs: number) => void;
}

/** Fallback size unit before the box is measured (it is measured before the first paint). */
const DEFAULT_UNIT = 8;

/**
 * Sparks drawn as SVG: a burst of discs flying out, or confetti strips falling. The SVG's
 * viewBox is the overlay's own size, so anchors (measured in overlay px) land exactly, and
 * every size comes from the overlay's unit. Marks move from elapsed time on each frame.
 */
function SparksSvg({
  kind,
  color,
  intensity,
  durationMs,
  anchor,
}: {
  kind: "burst" | "particles";
  color: string;
  intensity: 1 | 2 | 3;
  durationMs: number;
  anchor?: Point;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const box = useEffectBox(ref);
  const field = useMemo(() => {
    if (!box) return null;
    return kind === "burst"
      ? burstField(box, intensity, anchor)
      : confettiField(box, intensity, anchor);
    // Anchor is compared by value: a new object with the same point is the same effect.
  }, [box, kind, intensity, anchor?.x, anchor?.y]);

  useEffect(() => {
    const group = ref.current?.querySelector(".animation-layer__sparks");
    if (!group || !field) return;
    const marks = Array.from(group.children);
    return runFrames(
      durationMs,
      (ms) => {
        group.setAttribute("opacity", String(1 - ms / durationMs));
        field.sparks.forEach((spark, i) => {
          const p = sparkAt(spark, ms);
          marks[i]?.setAttribute("transform", `translate(${p.x} ${p.y}) rotate(${p.angle})`);
        });
      },
      () => group.setAttribute("opacity", "0"),
    );
  }, [field, durationMs]);

  return (
    <svg
      class="animation-layer__svg"
      data-style={kind}
      ref={ref}
      aria-hidden="true"
      {...(box ? { viewBox: `0 0 ${box.width} ${box.height}` } : {})}
      style={{ "--anim-color": color }}
    >
      <g class="animation-layer__sparks">
        {field?.sparks.map((spark, i) =>
          kind === "burst" ? (
            <circle key={i} r={field.width / 2} transform={`translate(${spark.x0} ${spark.y0})`} />
          ) : (
            <rect
              key={i}
              x={-field.width / 2}
              y={-field.height / 2}
              width={field.width}
              height={field.height}
              transform={`translate(${spark.x0} ${spark.y0}) rotate(${spark.angle0})`}
            />
          ),
        )}
      </g>
    </svg>
  );
}

function pathD(path: Point[]): string {
  if (path.length === 0) return "";
  const [first, ...rest] = path;
  return `M ${first!.x} ${first!.y} ${rest.map((p) => `L ${p.x} ${p.y}`).join(" ")}`;
}

function PathSvg({
  style,
  color,
  intensity,
  durationMs,
  path,
}: {
  style: "trail" | "dragon";
  color: string;
  intensity: 1 | 2 | 3;
  durationMs: number;
  path: Point[];
}) {
  const ref = useRef<SVGSVGElement>(null);
  const box = useEffectBox(ref);
  const u = box?.unit ?? DEFAULT_UNIT;
  const stroke = u * (0.5 + 0.25 * intensity);
  const d = pathD(path);
  const head = path[path.length - 1];

  return (
    <svg
      class="animation-layer__svg"
      data-style={style}
      ref={ref}
      aria-hidden="true"
      {...(box ? { viewBox: `0 0 ${box.width} ${box.height}` } : {})}
    >
      <path
        class="animation-layer__path-glow"
        d={d}
        stroke-width={stroke}
        pathLength={100}
        stroke-dasharray="100"
        stroke-dashoffset="100"
        style={{
          animation: `animation-path-draw ${durationMs}ms ease-out forwards`,
          "--anim-color": color,
        }}
      />
      {style === "dragon" && head && (
        <ellipse
          class="animation-layer__dragon-head"
          cx={head.x}
          cy={head.y}
          rx={u * (1 + 0.25 * intensity)}
          ry={u * (0.625 + 0.125 * intensity)}
          style={{ "--anim-color": color }}
        />
      )}
    </svg>
  );
}

function StyleSegment({ segment }: { segment: ActiveSegment }) {
  const styleProps = {
    "data-style": segment.style,
    "data-phase": segment.phase,
    style: {
      "--anim-color": segment.color,
      "--anim-duration": `${segment.durationMs}ms`,
    } as Record<string, string>,
  };

  switch (segment.style) {
    case "none":
      return null;
    case "flash":
      return (
        <div
          class={`animation-layer__flash animation-layer__flash--${segment.intensity}`}
          {...styleProps}
        />
      );
    case "burst":
      return (
        <SparksSvg
          kind="burst"
          color={segment.color}
          intensity={segment.intensity}
          durationMs={segment.durationMs}
          {...(segment.anchor ? { anchor: segment.anchor } : {})}
        />
      );
    case "sweep":
      return <div class="animation-layer__sweep" {...styleProps} />;
    case "banner":
      return (
        <div class="animation-layer__banner" {...styleProps}>
          {segment.text ?? ""}
        </div>
      );
    case "callout":
      return (
        <CalloutSegment
          text={segment.text ?? ""}
          color={segment.color}
          intensity={segment.intensity}
          durationMs={segment.durationMs}
        />
      );
    case "particles":
      return (
        <SparksSvg
          kind="particles"
          color={segment.color}
          intensity={segment.intensity}
          durationMs={segment.durationMs}
          {...(segment.anchor ? { anchor: segment.anchor } : {})}
        />
      );
    case "trail":
      return (
        <PathSvg
          style="trail"
          color={segment.color}
          intensity={segment.intensity}
          durationMs={segment.durationMs}
          path={segment.path ?? []}
        />
      );
    case "dragon":
      return (
        <PathSvg
          style="dragon"
          color={segment.color}
          intensity={segment.intensity}
          durationMs={segment.durationMs}
          path={segment.path ?? []}
        />
      );
    case "shake":
      return <div data-style="shake" data-phase={segment.phase} aria-hidden="true" />;
    case "spin":
      return <SpinSegment segment={segment} />;
    case "chips":
      return (
        <ChipsSegment
          color={segment.color}
          intensity={segment.intensity}
          durationMs={segment.durationMs}
          anchor={segment.anchor ?? { x: 0, y: 0 }}
          phase={segment.phase}
        />
      );
    default: {
      const _exhaustive: never = segment.style;
      return _exhaustive;
    }
  }
}

export function AnimationLayer({ segments, onShakeChange }: AnimationLayerProps) {
  useEffect(() => {
    const shake = segments.find((s) => s.style === "shake");
    onShakeChange?.(Boolean(shake), shake?.durationMs ?? 0);
  }, [segments, onShakeChange]);

  if (segments.length === 0) return null;

  return (
    <div class="animation-layer" data-testid="animation-layer">
      {segments.map((segment) => (
        <StyleSegment key={segment.id} segment={segment} />
      ))}
    </div>
  );
}
