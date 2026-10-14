import { useMemo, useState } from 'react';
import { parseTikz } from '../model/Parse';
import { applyParameter, controlFor } from '../model/Controls';

export function useTikzController() {
  const [source, setSource] = useState<string>('');

  // When the text changes call parser again and only use ONE slider per detected parameter.
  const result = useMemo(() => parseTikz(source), [source]);
  const controls = useMemo(
    () => result.parameters.map((param) => ({ param, spec: controlFor(param, source) })),
    [result, source],
  );

  const setParameter = (index: number, value: number) =>
    setSource((prev) => {
      const p = parseTikz(prev).parameters[index];
      return p ? applyParameter(prev, p, value) : prev;
    });

  return { source, plotDetected: result.plotDetected, controls, loadSource: setSource, setParameter };
}