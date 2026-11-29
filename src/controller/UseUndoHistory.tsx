// During the preparation of this work, Chase Lewis used Claude to help design and implement the file.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

// Records every change of `source` (typing, sliders, paste, upload all change
// it) and lets you step back with undo().
//
//   const { undo, canUndo } = useUndoHistory(source, updateSource);

import { useCallback, useEffect, useReducer, useState } from 'react';
import { EditHistory } from '../model/UndoHistory';

export function useUndoHistory(
  source: string,
  restore: (text: string) => void,
) {
  const [history] = useState(() => new EditHistory(source));

  // EditHistory is mutated in place, so force a re-render to refresh canUndo.
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (history.record(source, Date.now())) rerender();
  }, [source, history]);

  const undo = useCallback(() => {
    const text = history.undo();
    if (text === null) return;
    restore(text); // `source` becomes the old text; record() ignores it
    rerender();
  }, [history, restore]);

  const redo = useCallback(() => {
  const text = history.redo();
  if (text === null) return;
  restore(text);
  rerender(); 
  }, [history, restore]);

  return { undo, redo, canUndo: history.canUndo, canRedo: history.canRedo };
}
