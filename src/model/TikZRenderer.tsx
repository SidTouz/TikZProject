//AI USE DISCLOSURE:
// During the preparation of this work, Chase Lewis used Claude to help design and implement the TikZRenderer.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

// model/TikzRenderer.tsx  (keep whatever file name you are already using)
//
// Renders TikZ with the already-loaded /v1/tikzjax.js.
//
// How that build works: it only processes <script type="text/tikz"> elements
// from a function assigned to window.onload, and it replaces each processed
// script with <div><svg/></div>. It does not watch for new scripts. So for
// every render we:
//   1. append a fresh <script type="text/tikz"> to <body>,
//   2. call window.onload() ourselves, which makes TikZJax process it
//      (the WASM + core dump are downloaded/inflated once and then reused),
//   3. watch for TikZJax replacing our script, and copy the <svg> out.
//
// Renders are serialized, only the latest pending request is kept, and
// results are cached by (code + preamble) in a small LRU.

export class SupersededError extends Error {
  constructor() {
    super('Render superseded by a newer request');
    this.name = 'SupersededError';
  }
}

export interface TikzPreamble {
  /** package name -> options string, e.g. { pgfplots: '' } */
  packages: Record<string, string>;
  /** comma separated tikz libraries, e.g. "arrows.meta,calc" */
  libraries: string;
}

const FIRST_RENDER_TIMEOUT_MS = 120000; // first call downloads WASM + core dump
const RENDER_TIMEOUT_MS = 30000;
const CACHE_LIMIT = 40;

let firstRender = true;

/** Pull \usepackage / \usetikzlibrary lines out of the full document. */
export function extractPreamble(source: string): TikzPreamble {
  // strip unescaped comments so commented-out packages are ignored
  const clean = source.replace(/(^|[^\\])%.*$/gm, '$1');

  const packages: Record<string, string> = {};
  for (const m of clean.matchAll(/\\usepackage(?:\[([^\]]*)\])?\{([^}]*)\}/g)) {
    for (const raw of m[2].split(',')) {
      const name = raw.trim();
      if (name && name !== 'tikz') packages[name] = m[1] ?? '';
    }
  }

  const libs = new Set<string>();
  for (const m of clean.matchAll(/\\usetikzlibrary\{([^}]*)\}/g)) {
    for (const raw of m[1].split(',')) {
      const name = raw.trim();
      if (name) libs.add(name);
    }
  }

  return { packages, libraries: [...libs].join(',') };
}

const cacheKey = (code: string, pre: TikzPreamble) =>
  `${JSON.stringify(pre)}\u0000${code}`;

// ---- cache (insertion-ordered Map used as LRU) ----
const cache = new Map<string, string>();

export function peekCache(code: string, pre: TikzPreamble): string | undefined {
  const key = cacheKey(code, pre);
  const hit = cache.get(key);
  if (hit !== undefined) {
    cache.delete(key); // refresh recency
    cache.set(key, hit);
  }
  return hit;
}

function remember(code: string, pre: TikzPreamble, svg: string) {
  cache.set(cacheKey(code, pre), svg);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/**
 * Strip raw HTML/SVG DVI special directives (\special{dvisvgm:raw ...}, \special{html ...})
 * from user-supplied TeX source before TikZJax compiles it, preventing raw DOM injection
 * through TikZJax's innerHTML insertion.
 */
export function stripUnsafeSpecials(source: string): string {
  const re = /\\special\s*\{/g;
  let out = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(source)) !== null) {
    const braceStart = match.index + match[0].length;
    let depth = 1;
    let i = braceStart;
    while (i < source.length && depth > 0) {
      if (source[i] === '\\' && i + 1 < source.length) {
        i += 2; // skip escaped brace
        continue;
      }
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }

    const body = source.slice(braceStart, depth === 0 ? i - 1 : i).trimStart();
    if (/^(?:dvisvgm:raw\b|html\b)/i.test(body)) {
      out += source.slice(lastIndex, match.index);
      lastIndex = i;
      re.lastIndex = i;
    }
  }

  return out + source.slice(lastIndex);
}

/**
 * This TikZJax build ignores data-* attributes and only reads the script text.
 * It adds \begin{document} itself when the text has none, so when we have a
 * preamble we write the \begin{document} ourselves.
 */
function buildSource(code: string, pre: TikzPreamble): string {
  const body = stripUnsafeSpecials(code)
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\u0000-\u00FF]/g, '?');
  const lines: string[] = [];
  for (const [name, opts] of Object.entries(pre.packages)) {
    lines.push(opts ? `\\usepackage[${opts}]{${name}}` : `\\usepackage{${name}}`);
  }
  if (pre.libraries) lines.push(`\\usetikzlibrary{${pre.libraries}}`);
  return lines.length > 0
    ? `${lines.join('\n')}\n\\begin{document}\n${body}`
    : body;
}

type OnloadFn = (this: Window, ev: Event) => unknown;

// ---- single render through TikZJax ----
function renderOnce(code: string, pre: TikzPreamble): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const loader = (window as unknown as { onload: OnloadFn | null }).onload;
    if (typeof loader !== 'function') {
      reject(
        new Error(
          'tikzjax.js is not loaded: window.onload was not set. Check the <script src="/v1/tikzjax.js"> tag.',
        ),
      );
      return;
    }

    // TikZJax prints the TeX log with console.log; keep it so errors can be shown.
    const logLines: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      logLines.push(args.map(String).join(' '));
      origLog.apply(console, args);
    };
    const texMessage = () => {
      const i = logLines.findIndex((l) => l.startsWith('!'));
      return i >= 0 ? logLines.slice(i, i + 3).join('\n') : '';
    };

    const script = document.createElement('script');
    script.type = 'text/tikz';
    script.textContent = buildSource(code, pre);

    let finished = false;
    const finish = (fn: () => void) => {
      if (finished) return;
      finished = true;
      observer.disconnect();
      window.removeEventListener('unhandledrejection', onRejection);
      window.clearTimeout(timer);
      console.log = origLog;
      if (script.isConnected) script.remove();
      fn();
    };

    // TikZJax replaces our <script> with <div><svg/></div> in ONE operation,
    // so the record that removed our script also carries the result.
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (!Array.from(m.removedNodes).includes(script)) continue;

        const replacement = Array.from(m.addedNodes).find(
          (n): n is Element => n instanceof Element,
        );
        const svg: Element | null = replacement
          ? replacement.matches('svg')
            ? replacement
            : replacement.querySelector('svg')
          : null;

        if (svg) {
          // TikZJax gives its svg inline "position:absolute; overflow:visible",
          // which makes the drawing spill out of the preview. Drop that.
          svg.removeAttribute('style');
          const markup = svg.outerHTML;
          replacement?.remove();
          console.info('[tikz] got SVG, length', markup.length);
          finish(() => resolve(markup));
        } else {
          finish(() =>
            reject(
              new Error(texMessage() || 'TikZJax finished but produced no SVG.'),
            ),
          );
        }
        return;
      }
    });
    observer.observe(document.body, { childList: true });

    // When TeX fails, TikZJax throws inside an async function and leaves the
    // script in place; the only signal is an unhandled rejection.
    const onRejection = (ev: PromiseRejectionEvent) => {
      if (!script.isConnected) return;
      const reason =
        ev.reason instanceof Error ? ev.reason.message : String(ev.reason);
      if (reason.includes('replaceChild')) return; // leftover of an old timed-out render
      ev.preventDefault();
      finish(() =>
        reject(new Error(texMessage() || `TikZJax failed: ${reason}`)),
      );
    };
    window.addEventListener('unhandledrejection', onRejection);

    const timer = window.setTimeout(
      () =>
        finish(() =>
          reject(
            new Error(
              texMessage() ||
                'TikZ render timed out (is the WASM / core dump reachable?).',
            ),
          ),
        ),
      firstRender ? FIRST_RENDER_TIMEOUT_MS : RENDER_TIMEOUT_MS,
    );

    console.info('[tikz] rendering block');
    document.body.appendChild(script);
    try {
      void loader.call(window, new Event('load'));
    } catch (err) {
      finish(() =>
        reject(err instanceof Error ? err : new Error(String(err))),
      );
    }
  }).finally(() => {
    firstRender = false;
  });
}

// ---- serialized queue, latest-wins ----
interface Job {
  code: string;
  pre: TikzPreamble;
  resolve: (svg: string) => void;
  reject: (err: unknown) => void;
}

let busy = false;
let pending: Job | null = null;

async function pump() {
  if (busy || !pending) return;
  busy = true;
  const job = pending;
  pending = null;
  try {
    const svg = await renderOnce(job.code, job.pre);
    remember(job.code, job.pre, svg); // cache even if nobody wants it anymore
    job.resolve(svg);
  } catch (err) {
    job.reject(err);
  } finally {
    busy = false;
    void pump();
  }
}

/** Render one tikzpicture. Resolves with SVG markup. */
export function renderTikz(code: string, pre: TikzPreamble): Promise<string> {
  const cached = peekCache(code, pre);
  if (cached !== undefined) return Promise.resolve(cached);

  return new Promise<string>((resolve, reject) => {
    if (pending) pending.reject(new SupersededError());
    pending = { code, pre, resolve, reject };
    void pump();
  });
}