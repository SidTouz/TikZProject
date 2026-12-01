// AI USE DISCLOSURE:
// During the preparation of this work, Kessler Teague used Gemini to help design and implement the block switching functionality of this module.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

import type { TikzParameter } from "../model/Parse";
import type { SliderSpec } from "../model/Controls";
import { isTextKind } from "../model/Controls";

type Control = { param: TikzParameter; spec: SliderSpec; visible: boolean };

interface ParameterConfigurationProps {
  hasSource: boolean;
  plotDetected: boolean;
  controls: Control[];
  onVisibilityChange: (paramId: string, visible: boolean) => void;
  currentBlockIndex?: number;
  totalBlocks?: number;
}

interface ParameterPanelProps {
  controls: Control[];
  onChange: (index: number, value: number) => void;
  onTextChange: (index: number, text: string) => void;
  warnings?: string[];
  currentBlockIndex?: number;
}

export function ParameterConfigurationPanel({
  hasSource,
  plotDetected,
  controls,
  onVisibilityChange,
  currentBlockIndex = 0,
  totalBlocks = 0,
}: ParameterConfigurationProps) {
  if (!hasSource) {
    return <aside className="parameter-configuration-panel">Upload or paste a .tex file.</aside>;
  }
  if (!plotDetected) {
    return (
      <aside className="parameter-configuration-panel">
        {totalBlocks > 0
          ? `No adjustable parameters detected in TikZ Picture ${currentBlockIndex + 1}.`
          : "No plot detected."}
      </aside>
    );
  }

  const groups = [...new Set(controls.map((c) => c.param.group))];

  return (
    <aside className="parameter-configuration-panel">
      <div className="parameter-panel-header">
        <h2>Parameter Configuration</h2>
        {totalBlocks > 0 && (
          <span className="parameter-block-badge">
            Picture {currentBlockIndex + 1} of {totalBlocks}
          </span>
        )}
      </div>
      {groups.length === 0 ? (
        <p>No adjustable parameters detected.</p>
      ) : groups.map((group) => (
        <section key={`${currentBlockIndex}-${group}`} className="parameter-group">
          <h3>{group}</h3>
          {controls.map(({ param, visible }) =>
            param.group !== group ? null : (
              <label key={param.id} className="parameter-option">
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={(e) => onVisibilityChange(param.id, e.target.checked)}
                  aria-label={`Show ${param.name} control`}
                />
                <span>{param.name}</span>
              </label>
            )
          )}
        </section>
      ))}
    </aside>
  );
}

export default function ParameterPanel({
  controls,
  onChange,
  onTextChange,
  warnings = [],
  currentBlockIndex = 0,
}: ParameterPanelProps) {
  const visibleControls = controls.filter(({ visible }) => visible);
  const visibleGroups = [...new Set(visibleControls.map(({ param }) => param.group))];

  return (
    <aside className="parameter-panel">
      <div className="parameter-panel-header">
        <h2>Parameter View</h2>
      </div>

      {warnings.length > 0 && (
        <ul className="parameter-warnings">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}

      {visibleControls.length === 0 ? (
        <p>No parameters selected.</p>
      ) : (
        visibleGroups.map((group) => (
          <section key={`${currentBlockIndex}-${group}`} className="parameter-group">
            <h3>{group}</h3>
            {controls.map(({ param, spec, visible }, i) =>
              param.group !== group || !visible ? null : (
                <div key={param.id} className="parameter-control-row">
                  {isTextKind(param) ? (
                    <label className="parameter-label">
                      <span className="parameter-name">{param.name}</span>
                      <select
                        value={param.text}
                        onChange={(e) => onTextChange(i, e.target.value)}
                      >
                        {(param.options ?? []).map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <>
                      <label className="parameter-label">
                        <span className="parameter-name">{param.name}</span>
                        <input
                          type="range"
                          min={spec.min}
                          max={spec.max}
                          step={spec.step}
                          value={param.value}
                          onChange={(e) => onChange(i, e.target.valueAsNumber)}
                        />
                      </label>
                      <div className="parameter-number-wrapper">
                        <input
                          type="number"
                          step={spec.step}
                          value={param.value}
                          onChange={(e) =>
                            !Number.isNaN(e.target.valueAsNumber) &&
                            onChange(i, e.target.valueAsNumber)
                          }
                        />
                        {param.unit && <span className="parameter-unit">{param.unit}</span>}
                      </div>
                    </>
                  )}
                </div>
              )
            )}
          </section>
        ))
      )}
    </aside>
  );
}