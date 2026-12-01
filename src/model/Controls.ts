//AI USE DISCLOSURE:
// During the preparation of this work, Sid Touzeau used Claude to help design and implement the parser. 
// Sid Touzeau reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

import type { TikzParameter } from "./Parse";

export interface SliderSpec { min: number; max: number; step: number; }

/** Dropdown-type params: edited as text, never with a slider. */
export const isTextKind = (p: TikzParameter): boolean =>
  p.kind === "choice" || p.kind === "color";

function decimals(text: string): number {
  return text.includes(".") && !/e/i.test(text) ? text.split(".")[1].length : 0;
}

/** Slider range for numeric params. Call only when !isTextKind(p). */
export function controlFor(p: TikzParameter, source: string): SliderSpec {
  const d = decimals(source.slice(p.start, p.end));
  const step = d > 0 ? Math.pow(10, -d) : 0.1;   // matches the precision written in the source

  let spec: SliderSpec;
  switch (p.kind) {
    case "opacity":    spec = { min: 0, max: 1, step: 0.01 }; break;
    case "percent":    spec = { min: 0, max: 100, step: 1 }; break;
    case "angle":      spec = { min: -360, max: 360, step: 1 }; break;   // rotate=-30 is valid
    case "coordinate": spec = { min: -50, max: 50, step }; break;
    case "length":
      // shifts can be negative; sizes and radii can't
      spec = /shift/i.test(p.name)
        ? { min: -50, max: 50, step }
        : { min: 0, max: 50, step };
      break;
    case "choice":
    case "color":      // defensive: UI should render a <select> instead
      return { min: 0, max: 0, step: 1 };
    default:           spec = { min: -100, max: 100, step }; break;
  }

  // Never let the current value fall outside the slider
  return {
    ...spec,
    min: Math.min(spec.min, Math.floor(p.value)),
    max: Math.max(spec.max, Math.ceil(p.value)),
  };
}

/** Writes a number over p.start..p.end. Returns source unchanged if stale or invalid. */
export function applyParameter(source: string, p: TikzParameter, newValue: number): string {
  const old = source.slice(p.start, p.end);
  if (isTextKind(p) || !Number.isFinite(newValue) || parseFloat(old) !== p.value) return source;

  const text = String(Number(newValue.toFixed(Math.max(decimals(old), 2))));
  return source.slice(0, p.start) + text + source.slice(p.end);
}

/** Writes a dropdown choice over a choice/color token. */
export function applyTextParameter(source: string, p: TikzParameter, next: string): string {
  const current = source.slice(p.start, p.end).replace(/\s+/g, " ");
  if (!isTextKind(p) || current !== p.text) return source;   // stale check
  if (p.options && !p.options.includes(next)) return source; // only allowed values
  return source.slice(0, p.start) + next + source.slice(p.end);
}

export type Edit =
  | { param: TikzParameter; value: number }
  | { param: TikzParameter; text: string };

/** Applies several edits to the same original source, last offset first. */
export function applyParameters(source: string, edits: Edit[]): string {
  return [...edits]
    .sort((a, b) => b.param.start - a.param.start)
    .reduce(
      (s, e) => ("text" in e ? applyTextParameter(s, e.param, e.text) : applyParameter(s, e.param, e.value)),
      source
    );
}
