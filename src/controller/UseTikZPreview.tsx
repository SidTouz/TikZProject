//AI USE DISCLOSURE:
// During the preparation of this work, Chase Lewis used Claude to help design and implement the useTikZPreview function.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

// controller/useTikZPreview.ts
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  extractPreamble,
  peekCache,
  renderTikz,
  SupersededError,
  type TikzPreamble,
} from '../model/TikZRenderer';
import { buildPreviewSource } from '../model/Parse';

export interface TikzBlockRange {
  index: number;
  start: number;
  end: number;
}

export type PreviewStatus = 'idle' | 'rendering' | 'ready' | 'error';

export interface PreviewState {
  status: PreviewStatus;
  svg: string | null;
  error: string | null;
}

/** Debounce for slider / typing changes. */
const EDIT_DEBOUNCE_MS = 250;
/** Block switches render right away (cache hits are instant anyway). */
const SWITCH_DEBOUNCE_MS = 0;

export function useTikZPreview(
  source: string,
  block: TikzBlockRange | null,
): PreviewState {
  const [state, setState] = useState<PreviewState>({
    status: 'idle',
    svg: null,
    error: null,
  });

  const lastIndexRef = useRef<number | null>(null);
  const code = block ? buildPreviewSource(source, block) : '';
  const blockIndex = block ? block.index : -1;

  const preambleKey = useMemo(
    () => JSON.stringify(extractPreamble(source)),
    [source],
  );
/* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!code) {
      lastIndexRef.current = null;
      setState({ status: 'idle', svg: null, error: null });
      return;
    }

    const preamble: TikzPreamble = JSON.parse(preambleKey);

    const switched = lastIndexRef.current !== blockIndex;
    lastIndexRef.current = blockIndex;

    // Instant path: already rendered this exact code before.
    const cached = peekCache(code, preamble);
    if (cached !== undefined) {
      setState({ status: 'ready', svg: cached, error: null });
      return;
    }

    // Keep showing the previous SVG (dimmed) while the new one renders.
    setState((prev) => ({ ...prev, status: 'rendering', error: null }));

    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        renderTikz(code, preamble)
          .then((svg) => {
            if (!cancelled) setState({ status: 'ready', svg, error: null });
          })
          .catch((err) => {
            if (cancelled || err instanceof SupersededError) return;
            setState((prev) => ({
              status: 'error',
              svg: prev.svg,
              error: err instanceof Error ? err.message : String(err),
            }));
          });
      },
      switched ? SWITCH_DEBOUNCE_MS : EDIT_DEBOUNCE_MS,
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, blockIndex, preambleKey]);
  /* eslint-enable react-hooks/set-state-in-effect */
  return state;
}