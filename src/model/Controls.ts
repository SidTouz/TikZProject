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
  const step = d > 0 ? Math.pow(10, -d) : 0.1;  // Minimum 0.1 step
  const places = Math.max(d, 2);

  // Simple spec builder - no snapping gymnastics
  const _spec = (min: number, max: number, step: number): SliderSpec => {
    // Ensure step isn't too small for the range
    const rangeSize = max - min;
    const maxSteps = 500;
    const adjustedStep = rangeSize / step > maxSteps ? rangeSize / maxSteps : step;
    
    return {
      min: Number(min.toFixed(places)),
      max: Number(max.toFixed(places)),
      step: Number(adjustedStep.toFixed(places))
    };
  };
  void _spec;

  switch (p.kind) {
    case "opacity":
      return { min: 0, max: 1, step: 0.01 };
      
    case "percent":
      return { min: 0, max: 100, step: 1 };
      
    case "angle":
      return { min: 0, max: 360, step: 1 };
      
    case "coordinate": {
      // Fixed range around current value
      return { min: -50, max: 50, step: 0.1 };
    }
      
    case "length": {
      // For radius/sizes: 0 to reasonable max
      return { min: 0, max: 50, step: 0.1 };
    }
      
    default: {
      return { min: -100, max: 100, step: Math.max(step, 0.1) };
    }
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