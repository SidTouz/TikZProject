import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTikz, parseTikzBlocks } from "./Parse";
import { applyParameter } from "./Controls";
import { stripUnsafeSpecials } from "./TikZRenderer";
import { isTexFile, MAX_TEX_FILE_BYTES, readTexFile } from "./TexDocument";
import { EditHistory, MAX_HISTORY_STEPS } from "./UndoHistory";

describe("TikZ parser", () => {
  it("parses parameters for samples/my_plot-1.tex", () => {
    const src = readFileSync("samples/my_plot-1.tex", "utf8");
    const result = parseTikz(src);
    
    expect(result.plotDetected).toBe(true);
    expect(result.parameters).toHaveLength(18);
    expect(result.parameters[0]).toMatchObject({
      group: "filldraw 1",
      name: "color mix %",
      kind: "percent",
      value: 60,
    });
  });

  it("parses multiple tikzpicture blocks in samples/my_plot-2.tex", () => {
  const src = readFileSync("samples/my_plot-2.tex", "utf8");
  const blocks = parseTikzBlocks(src);

  expect(blocks).toHaveLength(3);

  const expectedCounts = [18, 16, 16];

  blocks.forEach((block, i) => {
    expect(block.plotDetected).toBe(true);
    expect(block.parameters).toHaveLength(expectedCounts[i]);
  });
});

  it("applies valid parameter edits and ignores non-finite values", () => {
    const src = readFileSync("samples/my_plot-1.tex", "utf8");
    const firstParam = parseTikz(src).parameters[0];

    const updated = applyParameter(src, firstParam, 42);
    expect(parseTikz(updated).parameters[0].value).toBe(42);
    expect(applyParameter(src, firstParam, Number.NaN)).toBe(src);
    expect(applyParameter(src, firstParam, Number.POSITIVE_INFINITY)).toBe(src);
  });
});

describe("Security & resource bounds", () => {
  it("strips unsafe dvisvgm:raw and html \\special directives while keeping normal TikZ", () => {
    const malicious = [
      "\\begin{tikzpicture}",
      "\\special{dvisvgm:raw <svg onload='x'>{nested}</svg>}",
      "\\special{html <img src=x onerror=y>}",
      "\\special{papersize=100pt,100pt}",
      "\\draw (0,0) circle (1);",
      "\\end{tikzpicture}",
    ].join("\n");

    const sanitized = stripUnsafeSpecials(malicious);
    expect(sanitized).not.toContain("dvisvgm:raw");
    expect(sanitized).not.toContain("onerror");
    expect(sanitized).toContain("\\special{papersize=100pt,100pt}");
    expect(sanitized).toContain("\\draw (0,0) circle (1);");
  });

  it("validates .tex file extension and enforces upload size limit", async () => {
    const validFile = new File(["\\begin{tikzpicture}\\end{tikzpicture}"], "diagram.TEX");
    const badExtFile = new File(["hello"], "notes.txt");
    const oversizedFile = new File([new Uint8Array(MAX_TEX_FILE_BYTES + 1)], "huge.tex");

    expect(isTexFile(validFile)).toBe(true);
    expect(isTexFile(badExtFile)).toBe(false);

    const doc = await readTexFile(validFile);
    expect(doc.name).toBe("diagram.TEX");

    await expect(readTexFile(badExtFile)).rejects.toThrow("Please choose a .tex file.");
    await expect(readTexFile(oversizedFile)).rejects.toThrow(/Maximum supported \.tex size/);
  });

  it("caps EditHistory undo stack at MAX_HISTORY_STEPS", () => {
    const history = new EditHistory("initial");
    for (let i = 1; i <= MAX_HISTORY_STEPS + 50; i++) {
      history.record(`state-${i}`, i * 1000);
    }

    let undoCount = 0;
    while (history.canUndo) {
      history.undo();
      undoCount++;
    }
    expect(undoCount).toBe(MAX_HISTORY_STEPS);
  });
});
