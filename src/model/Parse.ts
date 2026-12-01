//AI USE DISCLOSURE:
// During the preparation of this work, Sid Touzeau used Claude to help design and implement the parser. 
// Sid Touzeau reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.
//
// During the preparation of this work, Kessler Teague used Gemini to help design and implement the block switching functionality of this module.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

// ======================= Types =======================
export type ParameterKind =
  | "length" | "angle" | "opacity" | "percent" | "coordinate" | "number"
  | "choice" | "color";            

export interface TikzParameter {
  id: string;
  name: string;          // label for panel, (ie "line width", "circle 1 radius" )
  group: string;         // owning command, e.g. "draw 2", "axis 1", "picture"
  kind: ParameterKind;   // decides which control the UI shows
  value: number;         // unused (0) for "choice" and "color"
  unit: string | null;
  start: number;         // offset of the number/token in the original source
  end: number;           // (the unit is not included, so write-back keeps it)
  text?: string;         //current token for "choice" / "color"
  options?: string[];    
}

export interface ParseResult {
  plotDetected: boolean;
  parameters: TikzParameter[];
  warnings?: string[];   
}

export interface TikzBlock {
  index: number;
  start: number;
  end: number;
  plotDetected: boolean;
  parameters: TikzParameter[];
  warnings: string[];    // "preview may not support this" shows up if something goes wrong during previewing
}

/** A parameter before it is given an id and group. */
type Raw = Omit<TikzParameter, "id" | "group">;

/** A span of the picture that is searched for parameters. */
interface Scope {
  label: string;
  type: "picture" | "scope" | "axis" | "statement";   
  start: number;
  end: number;
}

// Handles multiple options for the same type of style
interface OptToken {
  key: string | null;     // null for bare keywords like "thick" or "red!20"
  value: string;          // trimmed text after '=' (or the whole token if bare)
  valueStart: number;     // offsets relative to the option-list text
  valueEnd: number;
}

// handles \tikzset style definitions for tikzpictures instead of individual style definitions
interface StyleDef {
  name: string;
  start: number;          // absolute offsets in the full source
  end: number;
  raws: Raw[];            // parameters inside the style body (absolute offsets)
}

// ======================= Regular expressions =======================
const PREAMBLE_RE = /\\(usetikzlibrary|usepgfplotslibrary|tikzset|definecolor)\s*\{/g;

const TIKZ_PICTURE_GLOBAL_RE = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;
const AXIS_ENV_RE = /\\begin\{axis\}[\s\S]*?\\end\{axis\}/g;

const SCOPE_RE =
  /\\(filldraw|draw|fill|shade|path|node|coordinate)\b|\\begin\{(tikzpicture|axis|scope)\}/g;

const NUM = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?`;
const UNIT = String.raw`(?:pt|mm|cm|em|ex|in|bp)`;

const SCALAR_RE = new RegExp(
  String.raw`((?:^|,)\s*)([A-Za-z][^=,[\]{}]*?)(\s*=\s*)(${NUM})(?:${UNIT})?\s*(?=,|$)`, "g");

const MIX_RE = new RegExp(
  String.raw`(?:^|,)\s*(?:([A-Za-z][^=,[\]{}!]*?)\s*=\s*)?\{?\s*([A-Za-z]+)!(\d+(?:\.\d+)?)`, "g");

const N = String.raw`\s*(${NUM})(?:${UNIT})?\s*`;
const geo = (pattern: string) => new RegExp(pattern, "g");

const GEOMETRY: { shape: string; re: RegExp; parts: string[]; kind?: ParameterKind }[] = [
  { shape: "arc", re: geo(String.raw`\barc\s*\(${N}:${N}:${N}(?:\band\b${N})?\)`),
    parts: ["start angle", "end angle", "radius", "y radius"] },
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

const UNIT_AT_RE = new RegExp(`${UNIT}(?![A-Za-z])`, "y");

// ======================= pre-set options =======================

// xcolor base colors that work with no package options
const COLOR_NAMES = [
  "red", "green", "blue", "cyan", "magenta", "yellow", "black", "white",
  "gray", "darkgray", "lightgray", "brown", "lime", "olive", "orange",
  "pink", "purple", "teal", "violet",
];

// Bare keywords that belong to a mutually exclusive group -> dropdown
const CHOICE_GROUPS: { name: string; options: string[] }[] = [
  { name: "line thickness", options: ["ultra thin", "very thin", "thin", "semithick", "thick", "very thick", "ultra thick"] },
  { name: "dash style", options: ["solid", "dotted", "densely dotted", "loosely dotted", "dashed", "densely dashed", "loosely dashed", "dash dot", "dash dot dot"] },
  { name: "arrow", options: ["-", "->", "<-", "<->"] },
  { name: "label position", options: ["above", "below", "left", "right", "above left", "above right", "below left", "below right"] },
  { name: "decoration", options: ["snake", "zigzag", "coil", "bumps", "saw", "random steps"] },
  { name: "node shape", options: ["rectangle", "circle", "ellipse", "diamond", "star"] },
];

// keys whose value is a color: fill, draw, text, color, "line color", ...
const COLOR_KEY_RE = /^(?:fill|draw|text|color|[a-z ]+ color)$/i;
// red | red!20 | green!60!black | {black!50}
//const COLOR_EXPR_RE = /^\{?\s*[A-Za-z]+(?:![A-Za-z0-9.]+)*\s*\}?$/; -- delete

// static head of a color expression: red | red!20 | green!60!black | {black!50}
const COLOR_HEAD_RE = /^\{?\s*[A-Za-z]+(?:![A-Za-z]+|!\d+(?:\.\d+)?)*/;

const NUM_FULL_RE = new RegExp(`^${NUM}$`);

// Always warn: TikZJax fails on these 
const FEATURE_HINTS: { re: RegExp; message: string }[] = [
  { re: /\bdecorat(?:e|ion)\b/,
    message: "Decorations are not supported by the TikZJax preview. The .tex itself is unaffected." },
  { re: /\bdrop shadow\b|\bshadows\b/,
    message: "Shadows may not render in the TikZJax preview." },
];

// Warn only when the feature is used and the library is NOT loaded anywhere in the file
const LIBRARY_HINTS: { re: RegExp; library: RegExp; message: string }[] = [
{ re: /(?:\[|,)\s*(?:ellipse|diamond|star|regular polygon|trapezium)\s*(?:,|\])/,
    library: /\\usetikzlibrary\{[^}]*\bshapes/,
    message: "This node shape needs \\usetikzlibrary{shapes.geometric}." },
  { re: /\bStealth\b/,
    library: /\\usetikzlibrary\{[^}]*arrows\.meta/,
    message: "These arrow tips need \\usetikzlibrary{arrows.meta}." },
  { re: /\b(?:above|below|left|right)(?: (?:left|right))?\s*=\s*of\b/,
    library: /\\usetikzlibrary\{[^}]*positioning/,
    message: "Relative positioning needs \\usetikzlibrary{positioning}." },
];



// ======================= Filtering  =======================

function stripComments(src: string): string {
  return src.replace(/(^|[^\\])%.*$/gm, (m, pre: string) => pre + " ".repeat(m.length - pre.length));
}

function maskBraces(s: string): string {
  let depth = 0;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "{") { depth++; out += c; }
    else if (c === "}") { depth--; out += c; }
    else out += depth > 0 ? " " : c;
  }
  return out;
}

function findClosingBracket(src: string, start: number): number {
  let depth = 1;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "[") depth++;
    else if (src[i] === "]" && --depth === 0) return i;
  }
  return -1;
}

// `start` is the index just after '{'.
function findClosingBrace(src: string, start: number): number {
  let depth = 1;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

function statementEnd(src: string, start: number): number {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth < 0) return i;
    else if (src[i] === ";" && depth === 0) return i + 1;
  }
  return src.length;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ======================= Sorting =======================
function unitAfter(src: string, end: number): string | null {
  UNIT_AT_RE.lastIndex = end;
  return UNIT_AT_RE.exec(src)?.[0] ?? null;
}

function kindFor(name: string, unit: string | null): ParameterKind {
  if (/\b(?:angle|rotate)\b|^bend (?:left|right)$|^(?:in|out)$/i.test(name)) return "angle";
  if (/\bopacity\b/i.test(name)) return "opacity";
  if (unit || /width|height|radius|sep\b|size|shift|step|dist|amplitude/i.test(name)) return "length"; // CHANGED: + amplitude
  return "number";
}

function make(region: string, name: string, text: string, start: number, kind?: ParameterKind): Raw {
  const end = start + text.length;
  const unit = unitAfter(region, end);
  return { name, kind: kind ?? kindFor(name, unit), value: parseFloat(text), unit, start, end };
}

// ======================= option-list parsing =======================

/** Split an option list on top-level commas, respecting nested {} and []. */
function splitOptions(text: string): OptToken[] {
  const tokens: OptToken[] = [];
  let depth = 0;
  let start = 0;

  const push = (end: number) => {
    const raw = text.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    if (!body) return;
    const base = start + lead;

    let d = 0;
    let eq = -1;
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c === "{" || c === "[") d++;
      else if (c === "}" || c === "]") d--;
      else if (c === "=" && d === 0) { eq = i; break; }
    }

    if (eq === -1) {
      tokens.push({ key: null, value: body, valueStart: base, valueEnd: base + body.length });
    } else {
      const rawVal = body.slice(eq + 1);
      const vLead = rawVal.length - rawVal.trimStart().length;
      const value = rawVal.trim();
      const vs = base + eq + 1 + vLead;
      tokens.push({ key: body.slice(0, eq).trim(), value, valueStart: vs, valueEnd: vs + value.length });
    }
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (c === "," && depth === 0) { push(i); start = i + 1; }
  }
  push(text.length);
  return tokens;
}

/** Dropdown params (choices, colors) and nested {...} options. */
function parseTokens(region: string, text: string, abs: number): Raw[] {
  const out: Raw[] = [];

  for (const t of splitOptions(text)) {
    const at = abs + t.valueStart;

    // 1. bare keyword from a known group -> dropdown
    if (t.key === null) {
      const norm = t.value.replace(/\s+/g, " ");
      const group = CHOICE_GROUPS.find((g) => g.options.includes(norm));
      if (group) {
        out.push({
          name: group.name, kind: "choice", value: 0, unit: null,
          start: at, end: abs + t.valueEnd, text: norm, options: group.options,
        });
        continue;
      }
    }

    // 2. colors: only the color NAME is replaceable, so "!20" and any macro tail are preserved
    const isColorKey = t.key !== null && COLOR_KEY_RE.test(t.key);

    // Color mixes are handled by MIX_RE. Don't create a second
    // color dropdown parameter for expressions such as red!60.
    const hasColorMix = t.value.includes("!");

    const head =
      (t.key === null || isColorKey) && !hasColorMix
        ? COLOR_HEAD_RE.exec(t.value)?.[0]
        : undefined;
    if (head) {
      const label = t.key === null ? "color" : /color$/i.test(t.key) ? t.key : `${t.key} color`;
      let n = 0;
      for (const m of head.matchAll(/[A-Za-z]+/g)) {
        if (!COLOR_NAMES.includes(m[0])) continue;   // custom colors are left alone
        n++;
        const s = at + (m.index ?? 0);
        out.push({
          name: n === 1 ? label : `${label} ${n}`, kind: "color", value: 0, unit: null,
          start: s, end: s + m[0].length, text: m[0], options: COLOR_NAMES,
        });
      }
      continue;
    }

    // 3. nested options, e.g. decoration={snake, amplitude=1mm}
    if (t.key !== null && t.value.startsWith("{") && t.value.endsWith("}")) {
      out.push(...parseOptionList(region, at + 1, t.value.length - 2));
    }
  }
  return out;
}

/** Parse one option list: numbers, color mixes, then dropdown tokens.
 *  `abs` is the offset of the first character inside the brackets/braces. */
function parseOptionList(region: string, abs: number, len: number): Raw[] {
  const text = region.slice(abs, abs + len);
  const masked = maskBraces(text);
  const out: Raw[] = [];

  for (const m of masked.matchAll(SCALAR_RE)) {
    const s = abs + (m.index ?? 0) + m[1].length + m[2].length + m[3].length;
    out.push(make(region, m[2].trim(), m[4], s));
  }
  // MIX runs on the unmasked text so it can see inside draw={black!50}.
  for (const m of text.matchAll(MIX_RE)) {
    const s = abs + (m.index ?? 0) + m[0].length - m[3].length;
    out.push(make(region, `${m[1]?.trim() ?? m[2]} mix %`, m[3], s, "percent"));
  }
  out.push(...parseTokens(region, text, abs));
  return out;
}

// ======================= handling \foreach  =======================

const FOREACH_RE = /\\foreach\b[^{}]*?\bin\s*\{/g;

/** Makes the numbers in the \foreach list editable (e.g. 0,...,5 -> start, end). */
function parseForeach(region: string): { group: string; raw: Raw }[] {
  const out: { group: string; raw: Raw }[] = [];
  let n = 0;

  for (const m of region.matchAll(FOREACH_RE)) {
    const open = (m.index ?? 0) + m[0].length;          // just after '{'
    const close = findClosingBrace(region, open);
    if (close === -1) continue;

    const group = `foreach ${++n}`;
    const toks = splitOptions(region.slice(open, close));
    const dots = toks.findIndex((t) => t.key === null && /^(?:\.\.\.|\\ldots)$/.test(t.value));

    toks.forEach((t, i) => {
      if (t.key !== null || !NUM_FULL_RE.test(t.value)) return;
      const name = dots < 0 ? `value ${i + 1}` : i > dots ? "end" : i === 0 ? "start" : "second";
      out.push({
        group,
        raw: { name, kind: "number", value: parseFloat(t.value), unit: null,
               start: open + t.valueStart, end: open + t.valueEnd },
      });
    });
  }
  return out;
}

// ======================= handling \tikzset styles =======================

const TIKZSET_RE = /\\tikzset\s*\{/g;
const STYLE_DEF_RE = new RegExp(String.raw`([A-Za-z][^,={}/]*?)\s*/\.(?:append )?style\s*=\s*\{`, "g");

/** Finds every `name/.style={...}` inside every \tikzset{...} in the whole source. */
function parseTikzsetStyles(src: string): StyleDef[] {
  const out: StyleDef[] = [];

  for (const m of src.matchAll(TIKZSET_RE)) {
    const open = (m.index ?? 0) + m[0].length;
    const close = findClosingBrace(src, open);
    if (close === -1) continue;

    const inner = src.slice(open, close);
    for (const d of inner.matchAll(STYLE_DEF_RE)) {
      const bodyStart = open + (d.index ?? 0) + d[0].length;   // just after '{'
      const bodyEnd = findClosingBrace(src, bodyStart);
      if (bodyEnd === -1 || bodyEnd > close) continue;
      out.push({
        name: d[1].trim(),
        start: open + (d.index ?? 0),
        end: bodyEnd + 1,
        raws: parseOptionList(src, bodyStart, bodyEnd - bodyStart),
      });
    }
  }
  return out;
}

/** Block text plus any library/style/color setup that lives outside tikzpicture blocks. */
export function buildPreviewSource(source: string, block: { start: number; end: number }): string {
  const src = stripComments(source);
  const blocks = [...src.matchAll(TIKZ_PICTURE_GLOBAL_RE)].map(
    (m): [number, number] => [m.index ?? 0, (m.index ?? 0) + m[0].length],
  );
  const parts: string[] = [];

  for (const m of src.matchAll(PREAMBLE_RE)) {
    const at = m.index ?? 0;
    if (blocks.some(([a, b]) => at >= a && at < b)) continue;   // inside a picture already
    const close = findClosingBrace(src, at + m[0].length);
    if (close === -1) continue;
    let end = close + 1;

    if (m[1] === "definecolor") {            // \definecolor{name}{model}{spec}
      for (let k = 0; k < 2; k++) {
        const gap = /^\s*\{/.exec(src.slice(end));
        if (!gap) break;
        const c = findClosingBrace(src, end + gap[0].length);
        if (c === -1) break;
        end = c + 1;
      }
    }
    parts.push(src.slice(at, end));
  }
  return [...parts, src.slice(block.start, block.end)].join("\n");
}

/** True if `name` appears as a bare option, e.g. [box] or [draw, box]. */
function usesStyle(region: string, name: string): boolean {
  return new RegExp(String.raw`[\[,]\s*${escapeRe(name)}\s*[,\]]`).test(region);
}

function collectWarnings(region: string, src: string): string[] {
  const out = FEATURE_HINTS.filter((h) => h.re.test(region)).map((h) => h.message);
  for (const h of LIBRARY_HINTS) {
    if (h.re.test(region) && !h.library.test(src)) out.push(h.message);
  }
  return out;
}

// ======================= Parsing =======================
function findScopes(region: string): Scope[] {
  const counts: Record<string, number> = {};
  const scopes: Scope[] = [];

  for (const m of region.matchAll(SCOPE_RE)) {
    const start = m.index ?? 0;
    const name = m[1] ?? m[2];
    const type: Scope["type"] = m[1] ? "statement"
      : name === "axis" ? "axis"
      : name === "scope" ? "scope"
      : "picture";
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

function parseGeometry(region: string, masked: string, offset: number): Raw[] {
  const out: Raw[] = [];
  const claimed: [number, number][] = [];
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
        if (text === undefined) return;
        const rel = m[0].indexOf(text, cursor);
        cursor = rel + text.length;
        out.push(make(region, `${shape} ${n} ${part}`, text, offset + at + rel, kind));
      });
    }
  }
  return out;
}

function parseScope(region: string, scope: Scope, skipGeometry: boolean): Raw[] {
  const text = region.slice(scope.start, scope.end);
  const masked = maskBraces(text);
  const out: Raw[] = [];

  for (const open of masked.matchAll(/\[/g)) {
    const from = (open.index ?? 0) + 1;
    const to = findClosingBracket(masked, from);
    if (to === -1) continue;
    out.push(...parseOptionList(region, scope.start + from, to - from));
  }

  if (scope.type === "statement" && !skipGeometry) {
    out.push(...parseGeometry(region, masked, scope.start));
  }
  return out;
}

const isContent = (s: Scope) => s.type === "statement" || s.type === "axis";

/** `extras` are style parameters that already have absolute offsets. */
function parsePictureRegion(
  region: string,
  base: number,
  blockIndex: number,
  extras: (Raw & { group: string })[] = [],
): ParseResult {
  const scopes = findScopes(region);
  const loops = parseForeach(region);

  // a bare scope/picture isn't a plot, but a foreach header counts
  if (!scopes.some(isContent) && loops.length === 0) {
    return { plotDetected: false, parameters: [] };
  }

  const axisRanges = [...region.matchAll(AXIS_ENV_RE)].map(
    (m): [number, number] => [m.index ?? 0, (m.index ?? 0) + m[0].length],
  );
  const inAxis = (pos: number) => axisRanges.some(([a, b]) => pos >= a && pos < b);

  const local = [
    ...scopes.flatMap((s) => parseScope(region, s, inAxis(s.start)).map((p) => ({ ...p, group: s.label }))),
    ...loops.map(({ group, raw }) => ({ ...raw, group })),
  ].map((p) => ({ ...p, start: p.start + base, end: p.end + base }));

  const seen = new Set<number>();
  const parameters = [...local, ...extras]
    .filter((p) => {
      if (seen.has(p.start)) return false;
      seen.add(p.start);
      return true;
    })
    .sort((a, b) => a.start - b.start)
    .map((p, i): TikzParameter => ({ ...p, id: `${blockIndex}-${i}` }));

  return { plotDetected: true, parameters };
}

export function parseTikzBlocks(source: string): TikzBlock[] {
  const src = stripComments(source);
  const matches = [...src.matchAll(TIKZ_PICTURE_GLOBAL_RE)];
  const styles = parseTikzsetStyles(src);          // whole-document scan

  return matches.map((match, idx) => {
    const region = match[0];
    const start = match.index ?? 0;
    const end = start + region.length;

    // attach styles defined inside this block, or defined elsewhere but used here
    const extras = styles
      .filter((s) => (s.start >= start && s.end <= end) || usesStyle(region, s.name))
      .flatMap((s) => s.raws.map((r) => ({ ...r, group: `style ${s.name}` })));

    const { plotDetected, parameters } = parsePictureRegion(region, start, idx, extras);

    return {
      index: idx,
      start,
      end,
      plotDetected,
      parameters,
      warnings: plotDetected ? collectWarnings(region, src) : [],    };
  });
}

export function parseTikz(source: string, blockIndex = 0): ParseResult {
  const blocks = parseTikzBlocks(source);
  const target = blocks[blockIndex];
  if (!target) return { plotDetected: false, parameters: [] };
  return { plotDetected: target.plotDetected, parameters: target.parameters, warnings: target.warnings };
}