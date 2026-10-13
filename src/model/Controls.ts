//AI USE DISCLOSURE:
// During the preparation of this work, Sid Touzeau used Claude to help design and implement the parser. 
// Sid Touzeau reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

import type { TikzParameter } from "./Parse";

export interface SliderSpec { min: number; max: number; step: number; }

// handles controls for decimal numbers by counting how many numbers are after the "."
function decimals(text: string): number {
  return text.includes(".") && !/e/i.test(text) ? text.split(".")[1].length : 0;
}

// determine how "specific" a slider needs to be based on decimal points and the kind of parameter (ie percent or opacity)
export function controlFor(p: TikzParameter, source: string): SliderSpec {
  const d = decimals(source.slice(p.start, p.end));
  const fine = d > 0 ? Math.pow(10, -d) : 1;           // find precision of the original 
  const span = Math.max(Math.abs(p.value) * 2, 5);
  const places = Math.max(d, 2);

  // Build a spec whose grid (min + k*step) contains p.value exactly.
  const spec = (min: number, max: number, nominal: number): SliderSpec => {
    const step = Math.min(nominal, fine);
    const snap = (x: number) =>
      Number((p.value + Math.round((x - p.value) / step) * step).toFixed(places));
    return { min: snap(min), max: snap(max), step };
  };

  switch (p.kind) {
    case "opacity":    return spec(0, 1, 0.05);
    case "percent":    return spec(0, 100, 1);
    case "angle":      return spec(Math.min(0, p.value), Math.max(360, p.value), 1);
    case "coordinate": return spec(p.value - span, p.value + span, 0.1);
    case "length":
      return spec(p.value < 0 || /shift/i.test(p.name) ? p.value - span : 0,
                  Math.max(p.value * 3, 5), 0.1);
    default:
      return spec(p.value < 0 || /min|max/i.test(p.name) ? p.value - span : 0,
                  p.value + span, 1);
  }
}

/** writes `newValue` over the number at p.start..p.end. 
 * Returns the source unchanged if the value is invalid or the text there no longer matches what was parsed */
export function applyParameter(source: string, p: TikzParameter, newValue: number): string {
  const old = source.slice(p.start, p.end);
  if (!Number.isFinite(newValue) || parseFloat(old) !== p.value) return source;

  const text = String(Number(newValue.toFixed(Math.max(decimals(old), 2))));
  return source.slice(0, p.start) + text + source.slice(p.end);
}

/** Applies several edits to the same original source, last offset first. */
export function applyParameters(
  source: string,
  edits: { param: TikzParameter; value: number }[],
): string {
  return [...edits]
    .sort((a, b) => b.param.start - a.param.start)
    .reduce((s, e) => applyParameter(s, e.param, e.value), source);
}