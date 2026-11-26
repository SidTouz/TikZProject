//AI USE DISCLOSURE:
// During the preparation of this work, Chase Lewis used Claude to help design and implement the TikZPreview function.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

// view/TikzPreview.tsx
// (styles for this component live in App.css, next to the parameter panel)
import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { useTikZPreview, type TikzBlockRange } from '../controller/UseTikZPreview';

interface TikzPreviewProps {
  source: string;
  block: TikzBlockRange | null;
}

const STATUS_LABEL = {
  idle: 'Idle',
  rendering: 'Rendering…',
  ready: 'Up to date',
  error: 'Error',
} as const;

export default function TikzPreview({ source, block }: TikzPreviewProps) {
  const { status, svg, error } = useTikZPreview(source, block);
  const safeSvg = useMemo(
    () => (svg ? DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } }) : null),
    [svg],
  );

  return (
    <section className="tikz-preview" aria-label="Live TikZ preview">
      <header className="tikz-preview-header">
        <h2>Preview</h2>
        <span className={`tikz-preview-status tikz-preview-status-${status}`}>
          {STATUS_LABEL[status]}
        </span>
      </header>

      <div
        className={`tikz-preview-stage${
          status === 'rendering' ? ' tikz-preview-stage-busy' : ''
        }`}
        aria-busy={status === 'rendering'}
      >
        {safeSvg ? (
          <div
            className="tikz-preview-svg"
            dangerouslySetInnerHTML={{ __html: safeSvg }}
          />
        ) : (
          <p className="tikz-preview-empty">
            {status === 'rendering'
              ? 'Rendering…'
              : 'No tikzpicture to preview yet.'}
          </p>
        )}
      </div>

      {error && (
        <pre className="tikz-preview-error" role="alert">
          {error}
        </pre>
      )}
    </section>
  );
}