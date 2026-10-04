import { describe, expect, it } from "vitest";
import { parseTikz } from "./Parse";
import { applyParameter } from "./Controls";

const TIKZ = String.raw`\documentclass{article}
\usepackage{tikz}
\begin{document}
\begin{tikzpicture}
\filldraw[color=red!60, fill=red!5, very thick](-1,0) circle (1.5);
\fill[blue!50] (2.5,0) ellipse (1.5 and 0.5);
\draw[ultra thick, ->] (6.5,0) arc (0:220:1);
\end{tikzpicture}
\end{document}`;

const PGF = String.raw`\begin{tikzpicture}
\begin{axis}[xmin=-5, xmax=5, width=8cm, title={a, b=3}]
\addplot[domain=-2:2, line width=1.5pt, opacity=0.5] {x^2}; % opacity=0.9
\end{axis}
\end{tikzpicture}`;

const offsetsAreExact = (src: string) => {
  for (const p of parseTikz(src).parameters) {
    expect(Number(src.slice(p.start, p.end))).toBe(p.value);
  }
};

describe("detection", () => {
  it("returns no plot for plain LaTeX", () => {
    expect(parseTikz(String.raw`\begin{document}Hi\end{document}`))
      .toEqual({ plotDetected: false, parameters: [] });
  });
  it("returns no plot for an empty tikzpicture", () => {
    expect(parseTikz(String.raw`\begin{tikzpicture}\end{tikzpicture}`).plotDetected).toBe(false);
  });
  it("detects TikZ drawings and pgfplots", () => {
    expect(parseTikz(TIKZ).plotDetected).toBe(true);
    expect(parseTikz(PGF).plotDetected).toBe(true);
  });
});

describe("TikZ drawings", () => {
  const { parameters } = parseTikz(TIKZ);

  it("extracts colors, points and shape sizes in source order", () => {
    expect(parameters.map((p) => [p.name, p.value])).toEqual([
      ["color mix %", 60], ["fill mix %", 5],
      ["point 1 x", -1], ["point 1 y", 0],
      ["circle radius", 1.5],
      ["blue mix %", 50],
      ["point 1 x", 2.5], ["point 1 y", 0],
      ["ellipse x radius", 1.5], ["ellipse y radius", 0.5],
      ["point 1 x", 6.5], ["point 1 y", 0],
      ["arc start angle", 0], ["arc end angle", 220], ["arc radius", 1],
    ]);
  });

  it("groups parameters by command", () => {
    expect(parameters[0].group).toBe("filldraw 1");
    expect(parameters.find((p) => p.name === "ellipse x radius")!.group).toBe("fill 1");
    expect(parameters.find((p) => p.name === "arc end angle")!.group).toBe("draw 1");
  });

  it("assigns kinds for auto-mapped controls", () => {
    expect(parameters.find((p) => p.name === "arc end angle")!.kind).toBe("angle");
    expect(parameters.find((p) => p.name === "color mix %")!.kind).toBe("percent");
    expect(parameters.find((p) => p.name === "circle radius")!.kind).toBe("length");
  });

  it("has exact offsets", () => offsetsAreExact(TIKZ));
});

describe("pgfplots", () => {
  const { parameters } = parseTikz(PGF);

  it("extracts axis and addplot options, domain pairs, and skips braces/comments", () => {
    expect(parameters.map((p) => [p.name, p.value])).toEqual([
      ["xmin", -5], ["xmax", 5], ["width", 8],
      ["domain start", -2], ["domain end", 2],
      ["line width", 1.5], ["opacity", 0.5],
    ]);
    expect(parameters.find((p) => p.name === "width")!.unit).toBe("cm");
    expect(parameters.find((p) => p.name === "opacity")!.kind).toBe("opacity");
  });

  it("has exact offsets", () => offsetsAreExact(PGF));
});

describe("write-back", () => {
  it("changes a value in place and keeps the unit", () => {
    const p = parseTikz(PGF).parameters.find((q) => q.name === "width")!;
    expect(applyParameter(PGF, p, 10.5)).toContain("width=10.5cm");
  });
});