// AI USE DISCLOSURE:
// During the preparation of this work, Kessler Teague used Gemini to help design and implement the block switching functionality of this module.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

import { useCallback, useMemo, useState } from 'react';
import { parseTikzBlocks, type TikzBlock } from '../model/Parse';
import { applyParameter, applyTextParameter, controlFor } from '../model/Controls';

export interface TikzNavigation {
  currentIndex: number;
  totalTikzPictures: number;
  hasPrevious: boolean;
  hasNext: boolean;
  goToPrevious: () => void;
  goToNext: () => void;
  activeBlock: TikzBlock | null;
  blocks: TikzBlock[]; 
}

/**
 * This function helps the controller keep block selection the same when editing the file
 * Maps an offset in `prev` to the equivalent offset in `next` based on the space that changed between them.
 */
export function remapOffset(prev: string, next: string, offset: number): number {
  if (prev === next) return offset;

  const minLen = Math.min(prev.length, next.length);

  // Suffix FIRST
  let s = 0;
  while (s < minLen && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s++;

  let p = 0;
  while (p < minLen - s && prev[p] === next[p]) p++;

  const oldEditEnd = prev.length - s;
  const delta = next.length - prev.length;

  if (offset >= oldEditEnd) return offset + delta; // edit at/before block start
  if (offset <= p) return offset;                  // edit after block start
  return p;                                        // edit overlapped block start
}

/** Find the block that corresponds to a start offset. */
function resolveIndex(blocks: TikzBlock[], start: number): number {
  if (blocks.length === 0) return 0;
  const exact = blocks.findIndex((b) => b.start === start);
  if (exact !== -1) return exact;
  const containing = blocks.findIndex((b) => b.start <= start && start < b.end);
  if (containing !== -1) return containing;
  const following = blocks.findIndex((b) => b.start >= start);
  return following !== -1 ? following : blocks.length - 1;
}

interface State {
  source: string;
  activeStart: number;
  hiddenParameterIds: Set<string>;
}

export function useTikzController() {
  const [state, setState] = useState<State>({
    source: '',
    activeStart: 0,
    hiddenParameterIds: new Set(),
  });
  const { source, activeStart, hiddenParameterIds } = state;

  // Parse all \begin{tikzpicture}...\end{tikzpicture} blocks in the source
  const blocks = useMemo(() => parseTikzBlocks(source), [source]);
  const totalTikzPictures = blocks.length;
  // Keep the active index safely within bounds if the number of blocks changes
  const currentIndex = useMemo(
    () => resolveIndex(blocks, activeStart),
    [blocks, activeStart],
  );

  const activeBlock = totalTikzPictures > 0 ? blocks[currentIndex] ?? null : null;

  // Build slider/numerical controls for the currently active tikzpicture block
  const controls = useMemo(
    () =>
      activeBlock
        ? activeBlock.parameters.map((param) => ({
            param,
            spec: controlFor(param, source),
            visible: !hiddenParameterIds.has(param.id),
          }))
        : [],
    [activeBlock, source, hiddenParameterIds],
  );

  // Load new TeX content (resets selection to the first tikzpicture block)
  const loadSource = useCallback((newSource: string) => {
    const newBlocks = parseTikzBlocks(newSource);
    setState({
      source: newSource,
      activeStart: newBlocks[0]?.start ?? 0,
      hiddenParameterIds: new Set(),
    });
  }, []);

  // Update TeX content without resetting the active block index
  // Typing / pasting: keep the same block selected by remapping the offset
  const updateSource = useCallback((newSource: string) => {
    setState((prev) => ({
      ...prev,
      source: newSource,
      activeStart: remapOffset(prev.source, newSource, prev.activeStart),
    }));
  }, []);

  // Update a numeric parameter inside the currently selected tikzpicture block
  // Slider changes: edit inside the active block, selection stays put
  const setParameter = useCallback((paramIndex: number, value: number) => {
    setState((prev) => {
      const currentBlocks = parseTikzBlocks(prev.source);
      if (currentBlocks.length === 0) return prev;
      const idx = resolveIndex(currentBlocks, prev.activeStart);
      const p = currentBlocks[idx]?.parameters[paramIndex];
      if (!p) return prev;
      const newSource = applyParameter(prev.source, p, value);
      return {
        source: newSource,
        activeStart: remapOffset(prev.source, newSource, currentBlocks[idx].start),
        hiddenParameterIds: prev.hiddenParameterIds,
      };
    });
  }, []);

  // Update a parameter inside the currently selected tikzpicture block
  // Slider changes: edit inside the active block, selection stays put
  // Update a text-valued parameter (dropdown choice or color) in the active block
const setTextParameter = useCallback((paramIndex: number, text: string) => {
  setState((prev) => {
    const currentBlocks = parseTikzBlocks(prev.source);
    if (currentBlocks.length === 0) return prev;
    const idx = resolveIndex(currentBlocks, prev.activeStart);
    const p = currentBlocks[idx]?.parameters[paramIndex];
    if (!p) return prev;
    const newSource = applyTextParameter(prev.source, p, text);
    if (newSource === prev.source) return prev;
    return {
      source: newSource,
      activeStart: remapOffset(prev.source, newSource, currentBlocks[idx].start),
      hiddenParameterIds: prev.hiddenParameterIds,
    };
  });
}, []);

  const setParameterVisibility = useCallback((paramId: string, visible: boolean) => {
    setState((prev) => {
      const hiddenParameterIds = new Set(prev.hiddenParameterIds);
      if (visible) hiddenParameterIds.delete(paramId);
      else hiddenParameterIds.add(paramId);
      return { ...prev, hiddenParameterIds };
    });
  }, []);

  // Wrap-around navigation between tikzpicture blocks
  const goTo = useCallback(
    (delta: number) => {
      if (totalTikzPictures === 0) return;
      const nextIdx =
        (currentIndex + delta + totalTikzPictures) % totalTikzPictures;
      const target = blocks[nextIdx];
      if (target) setState((prev) => ({ ...prev, activeStart: target.start }));
    },
    [currentIndex, totalTikzPictures, blocks],
  );

  const goToPrevious = useCallback(() => goTo(-1), [goTo]);
  const goToNext = useCallback(() => goTo(1), [goTo]);

  const navigation: TikzNavigation = useMemo(
    () => ({
      currentIndex,
      totalTikzPictures,
      hasPrevious: totalTikzPictures > 1,
      hasNext: totalTikzPictures > 1,
      goToPrevious,
      goToNext,
      activeBlock,
      blocks,
    }),
    [currentIndex, totalTikzPictures, goToPrevious, goToNext, activeBlock, blocks],
  );

  return {
    source,
    plotDetected: activeBlock?.plotDetected ?? false,
    warnings: activeBlock?.warnings ?? [],
    controls,
    loadSource,
    updateSource,
    setParameter,
    setTextParameter,
    setParameterVisibility,
    navigation,
  };
}