// During the preparation of this work, Chase Lewis used Claude to help design and implement the file.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

// Undo stack of full text snapshots. stack[0] is the starting text and the
// last item is the current text.
// Edits that arrive within COALESCE_MS of each other replace the newest item
// instead of adding one, so a slider drag or a burst of typing is ONE undo step.

const COALESCE_MS = 600;
export const MAX_HISTORY_STEPS = 100;

export class EditHistory {
  private stack: string[];
  private lastChangeAt = 0;

  constructor(initial: string) {
    this.stack = [initial];
  }

  get canUndo(): boolean {
    return this.stack.length > 1;
  }
  
  private redoStack: string[] = [];

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Call with the current text after every change. Returns true if it was recorded. */
  record(value: string, now: number): boolean {
    const top = this.stack.length - 1;
    if (value === this.stack[top]) return false; // e.g. the text we just restored
    this.redoStack.length = 0;
    if (now - this.lastChangeAt <= COALESCE_MS) {
      this.stack[top] = value; // same burst of edits: overwrite
    } else {
      this.stack.push(value); // new undo step
      // Cap history depth to bound memory usage on long editing sessions
      if (this.stack.length > MAX_HISTORY_STEPS + 1) {
        this.stack.splice(0, this.stack.length - (MAX_HISTORY_STEPS + 1));
      }
    }
    this.lastChangeAt = now;
    return true;
  }

  /** Remove the newest step and return the text to restore (null if none). */
  undo(): string | null {
    if (!this.canUndo) return null;
    this.redoStack.push(this.stack.pop() as string);
    this.lastChangeAt = 0;
    return this.stack[this.stack.length - 1];
  }

  redo(): string | null {
  const text = this.redoStack.pop();
  if (text === undefined) return null;
  this.stack.push(text);
  this.lastChangeAt = 0;
  return text;
}
}
