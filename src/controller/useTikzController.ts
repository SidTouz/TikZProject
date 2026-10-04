import { useMemo, useState } from 'react';
import { parseTikz } from '../model/Parse';
import { applyParameter, controlFor } from '../model/Controls';

export function useTikzController() {
  const [source, setSource] = useState<string>('');
  const result = useMemo(() => parseTikz(source), [source]);

  const controls = useMemo(
    () => result.parameters.map((p) => ({ param: p, spec: controlFor(p, source) })),
    [result, source]
  );

  return {
    source,
    plotDetected: result.plotDetected,
    controls,
    loadSource: setSource,
    loadFile: async (file: File) => setSource(await file.text()),
    setParameter: (index: number, value: number) =>
      setSource((prev) => {
        const p = parseTikz(prev).parameters[index];
        return p ? applyParameter(prev, p, value) : prev;
      }),
  };
}