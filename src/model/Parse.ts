//AI USE DISCLOSURE:
// During the preparation of this work, Sid Touzeau used Claude to help design and implement the parser. 
// Sid Touzeau reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.
//
// During the preparation of this work, Kessler Teague used Gemini to help design and implement the block switching functionality of this module.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

// ======================= Types =======================
export type ParameterKind =
  | "length" | "angle" | "opacity" | "percent" | "coordinate" | "number";

export interface TikzParameter {
  id: string;
  name: string;          // label for panel, (ie "line width", "circle 1 radius" )
  group: string;         // owning command, e.g. "draw 2", "axis 1", "picture"
  kind: ParameterKind;   // decides which control the UI shows
  value: number;
  unit: string | null;
  start: number;         // offset of the number in the original source
  end: number;           // (the unit is not included, so write-back keeps it)
}

export interface ParseResult {
  plotDetected: boolean;
  parameters: TikzParameter[];
}

export interface TikzBlock {
  index: number;         // 0-based index of the tikzpicture block in the document
  start: number;         // character offset of \begin{tikzpicture} in the original source
  end: number;           // character offset after \end{tikzpicture} in the original source
  plotDetected: boolean;
  parameters: TikzParameter[];
}

/** A parameter before it is given an id and group. */
type Raw = Omit<TikzParameter, "id" | "group">;

/** A span of the picture that is searched for parameters. */
interface Scope {
  label: string;                              // "draw 1", "axis 1", "picture"
  type: "picture" | "axis" | "statement";
  start: number;                              // offsets relative to the picture text
  end: number;
}

// ======================= Regular expressions =======================

// Matches a single tikzpicture block (or all blocks when used with "g")
const TIKZ_PICTURE_GLOBAL_RE = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;

// finds axis blocks
const AXIS_ENV_RE = /\\begin\{axis\}[\s\S]*?\\end\{axis\}/g;

// finds start of either a supported statement or tikzpicture/axis block
const SCOPE_RE = /\\(filldraw|draw|fill|shade|path|node)\b|\\begin\{(tikzpicture|axis)\}/g;

const NUM = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?`;  // match numbers like -3, 3.14, .7, e-3, etc.
const UNIT = String.raw`(?:pt|mm|cm|em|ex|in|bp)`; // match numerical units

// matches key=number[unit], ( ie "line width=2pt", "opacity=0.5")
// Groups: 1 delimiter, 2 key, 3 "=", 4 number.
const SCALAR_RE = new RegExp(
  String.raw`((?:^|,)\s*)([A-Za-z][^=,[\]{}]*?)(\s*=\s*)(${NUM})(?:${UNIT})?\s*(?=,|$)`, "g");

// matches color!percent, ( ie "fill=blue!20" or "red!30" )
// Groups: 1 optional key, 2 color, 3 percent.
const MIX_RE = new RegExp(
  String.raw`(?:^|,)\s*(?:([A-Za-z][^=,[\]{}!]*?)\s*=\s*)?\{?\s*([A-Za-z]+)!(\d+(?:\.\d+)?)`, "g");

// One captured number with an optional unit and surrounding whitespace.
const N = String.raw`\s*(${NUM})(?:${UNIT})?\s*`;
const geo = (pattern: string) => new RegExp(pattern, "g");

// look and match basic TikZ shapes like circle, ellipse, etc 
// specific shapes come first so that generic patterns can't match it again
const GEOMETRY: { shape: string; re: RegExp; parts: string[]; kind?: ParameterKind }[] = [
  { shape: "arc", re: geo(String.raw`\barc\s*\(${N}:${N}:${N}(?:\band\b${N})?\)`),
    parts: ["start angle", "end angle", "radius", "y radius"] },   // 4th group is optional
  { shape: "ellipse", re: geo(String.raw`\bellipse\s*\(${N}\band\b${N}\)`),
    parts: ["x radius", "y radius"] },
  { shape: "circle", re: geo(String.raw`\bcircle\s*\(${N}\)`),
    parts: ["radius"] },
  { shape: "corner", re: geo(String.raw`\b(?:rectangle|grid)\s*\(${N},${N}\)`),
    parts: ["x", "y"], kind: "coordinate" },
  { shape: "point", re: geo(String.raw`\(${N},${N}\)`),
    parts: ["x", "y"], kind: "coordinate" },
  { shape: "polar point", re: geo(String.raw`\(${N}:${N}\)`),
    parts: ["angle", "radius"] },
];

// matches a unit DIRECTLY after a number
const UNIT_AT_RE = new RegExp(`${UNIT}(?![A-Za-z])`, "y");
// ======================= Filtering  =======================

/** Replace LaTeX comments with spaces to preserve string length so offsets stay valid. */
function stripComments(src: string): string {
  return src.replace(/(^|[^\\])%.*$/gm, (m, pre: string) => pre + " ".repeat(m.length - pre.length));
}

/** Blank out everything inside {...} while keeping length */
function maskBraces(s: string): string {
  let depth = 0;
  let out = "";
  for (let i = 0; i < s.length; i++) {   // index loop, not for...of, so emoji don't shift offsets
    const c = s[i];
    if (c === "{") { depth++; out += c; }
    else if (c === "}") { depth--; out += c; }
    else out += depth > 0 ? " " : c;
  }
  return out;
}

/** `start` is the index just after '['. Returns the index of the matching ']' or -1. */
function findClosingBracket(src: string, start: number): number {
  let depth = 1;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "[") depth++;
    else if (src[i] === "]" && --depth === 0) return i;
  }
  return -1;
}

/**  find the end of the statement starting at `start`: the next top-level ';',
 *  or the '}' that closes a group (like a \foreach body). */
function statementEnd(src: string, start: number): number {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth < 0) return i;
    else if (src[i] === ";" && depth === 0) return i + 1;
  }
  return src.length;
}

// ======================= Sorting =======================
/** Returns the unit written directly after the number ending at `end`, or null. */
function unitAfter(src: string, end: number): string | null {
  UNIT_AT_RE.lastIndex = end;
  return UNIT_AT_RE.exec(src)?.[0] ?? null;
}

/** chooses control type (angle, opacity, length, number) from the name and unit. */
function kindFor(name: string, unit: string | null): ParameterKind {
  if (/\b(?:angle|rotate)\b|^bend (?:left|right)$|^(?:in|out)$/i.test(name)) return "angle";
  if (/\bopacity\b/i.test(name)) return "opacity";
  if (unit || /width|height|radius|sep\b|size|shift|step|dist/i.test(name)) return "length";
  return "number";
}

/** Builds a Raw record for one number at `start`. `kind` overrides the inferred kind. */
function make(region: string, name: string, text: string, start: number, kind?: ParameterKind): Raw {
  const end = start + text.length;
  const unit = unitAfter(region, end);
  return { name, kind: kind ?? kindFor(name, unit), value: parseFloat(text), unit, start, end };
}
// ======================= Parsing =======================
/** find spans to search: tikzpicture/axis option lists and each supported statement
 *  Each span gets a label like "draw 2" in the order they're found  */
function findScopes(region: string): Scope[] {
  const counts: Record<string, number> = {};
  const scopes: Scope[] = [];

  for (const m of region.matchAll(SCOPE_RE)) {
    const start = m.index ?? 0;
    const name = m[1] ?? m[2];
    const type = m[1] ? "statement" : name === "axis" ? "axis" : "picture";
    let end: number;

    if (type === "statement") {
      end = statementEnd(region, start);
    } else {
      end = start + m[0].length;
      const open = /^\s*\[/.exec(region.slice(end));
      const close = open ? findClosingBracket(region, end + open[0].length) : -1;
      if (close !== -1) end = close + 1;
    }

    counts[name] = (counts[name] ?? 0) + 1;
    const label = type === "picture" ? "picture" : `${name} ${counts[name]}`;
    scopes.push({ label, type, start, end });
  }
  return scopes;
}

/** Finds shape numbers (circle, ellipse, arc, rectangle/grid corner, points) in one
 *  statement. `masked` is the statement with {...} blanked; `offset` is its position. */
function parseGeometry(region: string, masked: string, offset: number): Raw[] {
  const out: Raw[] = [];
  const claimed: [number, number][] = [];   // already used by a more specific shape
  const counts: Record<string, number> = {};

  for (const { shape, re, parts, kind } of GEOMETRY) {
    for (const m of masked.matchAll(re)) {
      const at = m.index ?? 0;
      if (claimed.some(([a, b]) => at >= a && at < b)) continue;
      claimed.push([at, at + m[0].length]);

      const n = (counts[shape] = (counts[shape] ?? 0) + 1);
      let cursor = 0;
      parts.forEach((part, i) => {
        const text = m[i + 1];
        if (text === undefined) return;               // optional group not present
        const rel = m[0].indexOf(text, cursor);       // groups appear in order
        cursor = rel + text.length;
        out.push(make(region, `${shape} ${n} ${part}`, text, offset + at + rel, kind));
      });
    }
  }
  return out;
}

/** find all parameters in one scope: option lists then shapes. */
function parseScope(region: string, scope: Scope, skipGeometry: boolean): Raw[] {
  const text = region.slice(scope.start, scope.end);
  const masked = maskBraces(text);
  const out: Raw[] = [];

  // Every '[' inside a supported statement opens an option list
  for (const open of masked.matchAll(/\[/g)) {
    const from = (open.index ?? 0) + 1;
    const to = findClosingBracket(masked, from);
    if (to === -1) continue;
    const abs = scope.start + from;

    for (const m of masked.slice(from, to).matchAll(SCALAR_RE)) {
      const s = abs + (m.index ?? 0) + m[1].length + m[2].length + m[3].length;
      out.push(make(region, m[2].trim(), m[4], s));
    }
    // MIX runs on the unmasked text so it can see inside draw={black!50}.
    for (const m of text.slice(from, to).matchAll(MIX_RE)) {
      const s = abs + (m.index ?? 0) + m[0].length - m[3].length;
      out.push(make(region, `${m[1]?.trim() ?? m[2]} mix %`, m[3], s, "percent"));
    }
  }

  if (scope.type === "statement" && !skipGeometry) {
    out.push(...parseGeometry(region, masked, scope.start));
  }
  return out;
}

/** Parses a single tikzpicture block slice at `base` offset in the full source. */
function parsePictureRegion(region: string, base: number, blockIndex: number): ParseResult {
  // "No plot" -> no supported statement and no axis
  const scopes = findScopes(region);
  if (!scopes.some((s) => s.type !== "picture")) {
    return { plotDetected: false, parameters: [] };
  }

  // Coordinates inside an axis are DATA coordinates (shape geometry skip)
  const axisRanges = [...region.matchAll(AXIS_ENV_RE)].map(
    (m): [number, number] => [m.index ?? 0, (m.index ?? 0) + m[0].length],
  );
  const inAxis = (pos: number) => axisRanges.some(([a, b]) => pos >= a && pos < b);

  const seen = new Set<number>();   // make sure only one control per number
  const parameters = scopes
    .flatMap((s) => parseScope(region, s, inAxis(s.start)).map((p) => ({ ...p, group: s.label })))
    .filter((p) => {
      if (seen.has(p.start)) return false;
      seen.add(p.start);
      return true;
    })
    .sort((a, b) => a.start - b.start)
    .map((p, i): TikzParameter => ({
      ...p,
      id: `${blockIndex}-${i}`,
      start: p.start + base,
      end: p.end + base,
    }));

  return { plotDetected: true, parameters };
}

/** Finds and parses all \begin{tikzpicture}...\end{tikzpicture} blocks in a .tex source. */
export function parseTikzBlocks(source: string): TikzBlock[] {
  const src = stripComments(source);
  const matches = [...src.matchAll(TIKZ_PICTURE_GLOBAL_RE)];

  return matches.map((match, idx) => {
    const region = match[0];
    const start = match.index ?? 0;
    const end = start + region.length;
    const { plotDetected, parameters } = parsePictureRegion(region, start, idx);

    return {
      index: idx,
      start,
      end,
      plotDetected,
      parameters,
    };
  });
}

/** Detects parameters in a tikzpicture of a .tex source (defaults to the first block). */
export function parseTikz(source: string, blockIndex = 0): ParseResult {
  const blocks = parseTikzBlocks(source);
  const target = blocks[blockIndex];
  if (!target) return { plotDetected: false, parameters: [] };
  return { plotDetected: target.plotDetected, parameters: target.parameters };
}