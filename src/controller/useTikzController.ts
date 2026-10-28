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
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  // Parse all \begin{tikzpicture}...\end{tikzpicture} blocks in the source
  const blocks = useMemo(() => parseTikzBlocks(source), [source]);
  const totalTikzPictures = blocks.length;

  // Keep the active index safely within bounds if the number of blocks changes
  const safeIndex =
    totalTikzPictures > 0
      ? ((currentIndex % totalTikzPictures) + totalTikzPictures) % totalTikzPictures
      : 0;

  const activeBlock = totalTikzPictures > 0 ? blocks[safeIndex] : null;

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
    setCurrentIndex(0);
  }, []);

  // Update TeX content from manual editor typing without resetting the active block index
  const updateSource = useCallback((newSource: string) => {
    setSource(newSource);
  }, []);

  // Update a parameter inside the currently selected tikzpicture block
  const setParameter = useCallback(
    (paramIndex: number, value: number) => {
      setSource((prev) => {
        const currentBlocks = parseTikzBlocks(prev);
        if (currentBlocks.length === 0) return prev;
        const idx =
          ((safeIndex % currentBlocks.length) + currentBlocks.length) %
          currentBlocks.length;
        const p = currentBlocks[idx]?.parameters[paramIndex];
        return p ? applyParameter(prev, p, value) : prev;
      });
    },
    [safeIndex],
  );

  // Wrap-around navigation between tikzpicture blocks
  const goToPrevious = useCallback(() => {
    setCurrentIndex((prev) =>
      totalTikzPictures > 0
        ? (prev - 1 + totalTikzPictures) % totalTikzPictures
        : 0,
    );
  }, [totalTikzPictures]);

  const goToNext = useCallback(() => {
    setCurrentIndex((prev) =>
      totalTikzPictures > 0 ? (prev + 1) % totalTikzPictures : 0,
    );
  }, [totalTikzPictures]);

  const navigation: TikzNavigation = useMemo(
    () => ({
      currentIndex: safeIndex,
      totalTikzPictures,
      // Wrap-around is enabled whenever there is more than 1 tikzpicture
      hasPrevious: totalTikzPictures > 1,
      hasNext: totalTikzPictures > 1,
      goToPrevious,
      goToNext,
      activeBlock,
      blocks,
    }),
    [safeIndex, totalTikzPictures, goToPrevious, goToNext, activeBlock, blocks],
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