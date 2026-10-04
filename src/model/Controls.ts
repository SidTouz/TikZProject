import type { TikzParameter } from "./Parse";

export interface SliderSpec { min: number; max: number; step: number; }

function decimals(text: string): number {
  return text.includes(".") && !/e/i.test(text) ? text.split(".")[1].length : 0;
}

export function controlFor(p: TikzParameter, source: string): SliderSpec {
  const d = decimals(source.slice(p.start, p.end));
  const step = d > 0 ? Math.pow(10, -d) : 1;
  const span = Math.max(Math.abs(p.value) * 2, 5);

  switch (p.kind) {
    case "opacity": return { min: 0, max: 1, step: 0.05 };
    case "percent": return { min: 0, max: 100, step: 1 };
    case "angle":   return { min: Math.min(0, p.value), max: Math.max(360, p.value), step: 1 };
    case "coordinate":
      return { min: p.value - span, max: p.value + span, step: 0.1 };
    case "length":
      return { min: p.value < 0 || /shift/i.test(p.name) ? p.value - span : 0,
               max: Math.max(p.value * 3, 5), step: Math.min(step, 0.1) };
    default: // plain numbers: xmin, xmax, samples, scale, ...
      return { min: p.value < 0 || /min|max|domain/i.test(p.name) ? p.value - span : 0,
               max: p.value + span, step };
  }
}

export function applyParameter(source: string, p: TikzParameter, newValue: number): string {
  const d = decimals(source.slice(p.start, p.end));
  const text = String(Number(newValue.toFixed(Math.max(d, 2))));
  return source.slice(0, p.start) + text + source.slice(p.end);
}