//AI USE DISCLOSURE:
// During the preparation of this work, Sid Touzeau used Claude to help design and implement the parser. 
// Sid Touzeau reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

export type ParameterKind =
  | "length" | "angle" | "opacity" | "percent" | "coordinate" | "number";

export interface TikzParameter {
  id: string;            // index in source order
  name: string;          // e.g. "line width", "point 1 x", "circle radius"
  group: string;         // e.g. "draw 2", "addplot 1", "axis 1"
  kind: ParameterKind;   
  value: number;
  unit: string | null;
  start: number;         // offsets of the number in the ORIGINAL source
  end: number;
}

export interface ParseResult {
  plotDetected: boolean;
  parameters: TikzParameter[];
}

const NUM = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?`;
const UNIT = String.raw`(?:pt|mm|cm|em|ex|in|bp)`;

const TIKZ_PICTURE_RE = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/;

const PLOT_PRESENCE_RE =
  /\\(?:filldraw|shadedraw|draw|fill|shade|path|node|addplot)\b|\\begin\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis)\}/;

// Commands used to label each parameter's group (position-based)
const COMMAND_RE =
  /\\(filldraw|shadedraw|draw|fill|shade|path|clip|node|addplot3?)\b|\\begin\{(axis|semilogxaxis|semilogyaxis|loglogaxis|scope)\}/g;

// Places where an option list "[...]" can start
const OPTION_OPEN_RE =
  /\\(?:filldraw|shadedraw|draw|fill|shade|path|clip|node|addplot3?\+?)\s*\[|\\begin\{(?:tikzpicture|scope|axis|semilogxaxis|semilogyaxis|loglogaxis)\}\s*\[|\b(?:node|circle|ellipse|arc|rectangle|grid|plot)\s*\[/g;

const AXIS_ENV_RE = /\\begin\{(axis|semilogxaxis|semilogyaxis|loglogaxis)\}[\s\S]*?\\end\{\1\}/g;

// key = number [unit]   (followed by comma or end of list)
const SCALAR_RE = new RegExp(
  String.raw`((?:^|,)\s*)([A-Za-z][^=,[\]{}]*?)(\s*=\s*)(${NUM})(?:${UNIT})?\s*(?=,|$)`, "g");

// domain = a:b  (optionally in braces)
const DOMAIN_RE = new RegExp(
  String.raw`((?:^|,)\s*)((?:[xyz]\s+)?domain)(\s*=\s*\{?\s*)(${NUM})(\s*:\s*)(${NUM})(?=\s*\}?\s*(?:,|$))`, "g");

// [key=]color!percent
const MIX_RE = new RegExp(
  String.raw`(?:^|,)\s*(?:([A-Za-z][^=,[\]{}!]*?)\s*=\s*)?\{?\s*([A-Za-z]+)!(\d+(?:\.\d+)?)`, "g");

const GEOMETRY: { re: RegExp; names: string[] }[] = [
  { re: new RegExp(String.raw`circle\s*\(\s*(${NUM})\s*(?:${UNIT})?\s*\)`, "g"),
    names: ["circle radius"] },
  { re: new RegExp(String.raw`ellipse\s*\(\s*(${NUM})\s*(?:${UNIT})?\s+and\s+(${NUM})\s*(?:${UNIT})?\s*\)`, "g"),
    names: ["ellipse x radius", "ellipse y radius"] },
  { re: new RegExp(String.raw`arc\s*\(\s*(${NUM})\s*:\s*(${NUM})\s*:\s*(${NUM})\s*(?:${UNIT})?\s*\)`, "g"),
    names: ["arc start angle", "arc end angle", "arc radius"] },
  { re: new RegExp(String.raw`\(\s*(${NUM})\s*(?:${UNIT})?\s*,\s*(${NUM})\s*(?:${UNIT})?\s*\)`, "g"),
    names: ["pt:x", "pt:y"] },
  { re: new RegExp(String.raw`\(\s*(${NUM})\s*:\s*(${NUM})\s*(?:${UNIT})?\s*\)`, "g"),
    names: ["pt:angle", "pt:radius"] },
];

/** Blank out LaTeX comments, preserving string length so offsets stay valid. */
function stripComments(src: string): string {
  return src.replace(/(^|[^\\])%.*$/gm, (m, pre: string) => pre + " ".repeat(m.length - pre.length));
}

/** Blank out {...} contents (same length). */
function maskBraces(s: string): string {
  let depth = 0;
  let out = "";
  for (const c of s) {
    if (c === "{") { depth++; out += c; }
    else if (c === "}") { depth--; out += c; }
    else out += depth > 0 ? " " : c;
  }
  return out;
}

/** `start` is the index just after '['; returns the matching ']' index or -1. */
function findClosingBracket(src: string, start: number): number {
  let depth = 1;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "[") depth++;
    else if (src[i] === "]" && --depth === 0) return i;
  }
  return -1;
}

function unitAfter(src: string, end: number): string | null {
  return new RegExp(`^${UNIT}`).exec(src.slice(end))?.[0] ?? null;
}

function kindFor(name: string, unit: string | null): ParameterKind {
  if (/angle|rotate/i.test(name)) return "angle";
  if (/opacity/i.test(name)) return "opacity";
  if (unit || /width|height|radius|sep|size|shift|step|dist/i.test(name)) return "length";
  return "number";
}

type Raw = Omit<TikzParameter, "id" | "group">;

function make(src: string, name: string, text: string, start: number, kind?: ParameterKind): Raw {
  const end = start + text.length;
  const unit = unitAfter(src, end);
  return { name, kind: kind ?? kindFor(name, unit), value: parseFloat(text), unit, start, end };
}

function parseOptions(src: string, region: string, base: number): Raw[] {
  const out: Raw[] = [];
  for (const open of region.matchAll(OPTION_OPEN_RE)) {
    const bStart = (open.index ?? 0) + open[0].length;
    const bEnd = findClosingBracket(region, bStart);
    if (bEnd === -1) continue;
    const raw = region.slice(bStart, bEnd);
    const masked = maskBraces(raw);
    const abs = base + bStart;

    for (const m of masked.matchAll(SCALAR_RE)) {
      const s = abs + (m.index ?? 0) + m[1].length + m[2].length + m[3].length;
      out.push(make(src, m[2].trim(), m[4], s));
    }
    for (const m of raw.matchAll(DOMAIN_RE)) {
      const s1 = abs + (m.index ?? 0) + m[1].length + m[2].length + m[3].length;
      const s2 = s1 + m[4].length + m[5].length;
      const name = m[2].trim();
      out.push(make(src, `${name} start`, m[4], s1, "number"));
      out.push(make(src, `${name} end`, m[6], s2, "number"));
    }
    for (const m of raw.matchAll(MIX_RE)) {
      const s = abs + (m.index ?? 0) + m[0].length - m[3].length;
      out.push({
        name: `${m[1]?.trim() ?? m[2]} mix %`, kind: "percent",
        value: parseFloat(m[3]), unit: null, start: s, end: s + m[3].length,
      });
    }
  }
  return out;
}

function parseGeometry(src: string, region: string, base: number, skip: [number, number][]): Raw[] {
  const masked = maskBraces(region);
  const out: Raw[] = [];
  for (const { re, names } of GEOMETRY) {
    for (const m of masked.matchAll(re)) {
      const mStart = m.index ?? 0;
      if (skip.some(([a, b]) => mStart >= a && mStart < b)) continue;
      let cursor = 0;
      names.forEach((name, i) => {
        const text = m[i + 1];
        const rel = m[0].indexOf(text, cursor);
        cursor = rel + text.length;
        const kind: ParameterKind | undefined =
          name === "pt:x" || name === "pt:y" ? "coordinate" : undefined;
        out.push(make(src, name, text, base + mStart + rel, kind));
      });
    }
  }
  return out;
}

export function parseTikz(source: string): ParseResult {
  const src = stripComments(source);

  const picture = TIKZ_PICTURE_RE.exec(src);             // first tikzpicture only
  if (!picture || !PLOT_PRESENCE_RE.test(picture[0])) {
    return { plotDetected: false, parameters: [] };
  }
  const region = picture[0];
  const base = picture.index;

  const axisRanges = [...region.matchAll(AXIS_ENV_RE)].map(
    (m): [number, number] => [m.index ?? 0, (m.index ?? 0) + m[0].length],
  );

  // Group labels: "draw 1", "draw 2", "addplot 1", ... by position
  const counts: Record<string, number> = {};
  const commands = [...region.matchAll(COMMAND_RE)].map((m) => {
    const name = (m[1] ?? m[2]).replace(/3$/, "");
    counts[name] = (counts[name] ?? 0) + 1;
    return { pos: base + (m.index ?? 0), label: `${name} ${counts[name]}` };
  });
  const groupAt = (pos: number) =>
    [...commands].reverse().find((c) => c.pos <= pos)?.label ?? "picture";

  const seen = new Set<number>();
  const raws = [...parseOptions(src, region, base), ...parseGeometry(src, region, base, axisRanges)]
    .filter((p) => !seen.has(p.start) && seen.add(p.start))
    .sort((a, b) => a.start - b.start);

  // Name points "point 1 x", "point 1 y", ... per group; assign ids
  const pointCount: Record<string, number> = {};
  const parameters: TikzParameter[] = raws.map((p, i) => {
    const group = groupAt(p.start);
    let name = p.name;
    if (name.startsWith("pt:")) {
      const part = name.slice(3);
      if (part === "x" || part === "angle") pointCount[group] = (pointCount[group] ?? 0) + 1;
      name = `point ${pointCount[group] ?? 1} ${part}`;
    }
    return { ...p, name, group, id: String(i) };
  });

  return { plotDetected: true, parameters };
}