import { readFileSync } from "node:fs";
import { it } from "vitest";
import { parseTikz } from "./Parse";

it("prints parameters for my plot", () => {
  const src = readFileSync("samples/my-plot.tex", "utf8");
  console.table(
    parseTikz(src).parameters.map(({ group, name, kind, value, unit }) => ({
      group, name, kind, value, unit,
    }))
  );
});