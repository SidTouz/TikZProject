// AI USE DISCLOSURE:
// During the preparation of this work, Kessler Teague used Gemini to help design and implement the block switching functionality of this module.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

import { useCallback, useMemo, useState } from 'react';
import { parseTikzBlocks, type TikzBlock } from '../model/Parse';
import { applyParameter, controlFor } from '../model/Controls';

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

export function useTikzController() {
  const [source, setSource] = useState<string>('');
  // Track active block by its unique text signature instead of index that can change during editing
  const [activeBlockSignature, setActiveBlockSignature] = useState<string | null>(null);
  
  // Parse all \begin{tikzpicture}...\end{tikzpicture} blocks in the source
  const blocks = useMemo(() => parseTikzBlocks(source), [source]);
  const totalTikzPictures = blocks.length;

  // resolving active block's signature. Falls back to the first block if necessary
  const effectiveSignature = useMemo(() => {
    if (blocks.length === 0) return null;

    // Check if a block with exact signature still exists
    const exists = blocks.some(
    (b) => source.slice(b.start, b.end) === activeBlockSignature
    );
  
    if (activeBlockSignature !== null && exists) {
      return activeBlockSignature;
    }
    // Fallback to the first block if nothing was selected or the active block was deleted
    return blocks[0] ? source.slice(blocks[0].start, blocks[0].end) : null;
  }, [activeBlockSignature, blocks, source]);
  
  // Derive current index dynamically (where active signature is now)
  const currentIndex = useMemo(() => {
    if (totalTikzPictures === 0 || !effectiveSignature) return 0;
    const index = blocks.findIndex(
      (b) => source.slice(b.start, b.end) === effectiveSignature
    );
    return index !== -1 ? index : 0;
  }, [blocks, effectiveSignature, source, totalTikzPictures]);

  const activeBlock = totalTikzPictures > 0 ? blocks[currentIndex] ?? null : null;


  // Build slider/numerical controls for the currently active tikzpicture block
  const controls = useMemo(
    () =>
      activeBlock
        ? activeBlock.parameters.map((param) => ({
            param,
            spec: controlFor(param, source),
          }))
        : [],
    [activeBlock, source],
  );

  // Load new TeX content (resets selection to the first tikzpicture block)
  const loadSource = useCallback((newSource: string) => {
    setSource(newSource);
    const newBlocks = parseTikzBlocks(newSource);
    if (newBlocks[0]) {
      setActiveBlockSignature(newSource.slice(newBlocks[0].start, newBlocks[0].end));
    } else {
      setActiveBlockSignature(null);
    }
  }, []);

  // Update TeX content from manual editor typing without jumping the current selection
  const updateSource = useCallback((newSource: string) => {
    setSource(newSource);
    // useMemo automatically relocates the block by its signature if it shifted down!
  }, []);

  // Update a parameter inside the currently selected tikzpicture block
  const setParameter = useCallback(
    (paramIndex: number, value: number) => {
      setSource((prev) => {
        const currentBlocks = parseTikzBlocks(prev);
        if (currentBlocks.length === 0) return prev;
        const idx =
          ((currentIndex % currentBlocks.length) + currentBlocks.length) %
          currentBlocks.length;
        const p = currentBlocks[idx]?.parameters[paramIndex];
        return p ? applyParameter(prev, p, value) : prev;
      });
    },
    [currentIndex],
  );

  // Wrap-around navigation between tikzpicture blocks
  const goToPrevious = useCallback(() => {
    if (totalTikzPictures === 0) return;
    const nextIdx = (currentIndex - 1 + totalTikzPictures) % totalTikzPictures;
    const targetBlock = blocks[nextIdx];
    if (targetBlock) {
      setActiveBlockSignature(source.slice(targetBlock.start, targetBlock.end));
    }
  }, [currentIndex, totalTikzPictures, blocks, source]);

  const goToNext = useCallback(() => {
    if (totalTikzPictures === 0) return;
    const nextIdx = (currentIndex + 1) % totalTikzPictures;
    const targetBlock = blocks[nextIdx];
    if (targetBlock) {
      setActiveBlockSignature(source.slice(targetBlock.start, targetBlock.end));
    }
  }, [currentIndex, totalTikzPictures, blocks, source]);

  const navigation: TikzNavigation = useMemo(
    () => ({
      currentIndex,
      totalTikzPictures,
      // Wrap-around is enabled whenever there is more than 1 tikzpicture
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
    controls,
    loadSource,
    updateSource,
    setParameter,
    navigation,
  };
}