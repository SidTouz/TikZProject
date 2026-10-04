import type { TikzParameter } from "../model/Parse";
import type { SliderSpec } from "../model/Controls";

interface Props {
  hasSource: boolean;
  plotDetected: boolean;
  controls: { param: TikzParameter; spec: SliderSpec }[];
  onChange: (index: number, value: number) => void;
}

export default function ParameterPanel({ hasSource, plotDetected, controls, onChange }: Props) {
  if (!hasSource) return <aside>Upload or paste a .tex file.</aside>;
  if (!plotDetected) return <aside>No plot detected.</aside>;

  const groups = [...new Set(controls.map((c) => c.param.group))];

  return (
    <aside>
      <h2>Parameters</h2>
      {groups.map((group) => (
        <section key={group}>
          <h3>{group}</h3>
          {controls.map(({ param, spec }, i) =>
            param.group !== group ? null : (
              <div key={param.id}>
                <label>
                  {param.name}
                  <input
                    type="range"
                    min={spec.min}
                    max={spec.max}
                    step={spec.step}
                    value={param.value}
                    onChange={(e) => onChange(i, e.target.valueAsNumber)}
                  />
                </label>
                <input
                  type="number"
                  step={spec.step}
                  value={param.value}
                  onChange={(e) =>
                    !Number.isNaN(e.target.valueAsNumber) && onChange(i, e.target.valueAsNumber)
                  }
                />
                {param.unit}
              </div>
            )
          )}
        </section>
      ))}
    </aside>
  );
}