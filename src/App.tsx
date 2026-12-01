// AI USE DISCLOSURE:
// During the preparation of this work, Kessler Teague used Gemini to help design and implement the block switching functionality of this module.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.
// During the preparation of this work, Chase Lewis used Claude to help design and implement the live preview.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

import './App.css';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import downloadFile from './model/DownloadFile.tsx';
import exportTikZ from './model/ExportTikZ.tsx';
import { useTexDocument } from './controller/TexDocumentController';
import { useTikzController } from './controller/useTikzController';
import ParameterPanel, { ParameterConfigurationPanel } from './view/ParameterPanel';
import { FileUploadView } from './view/FileUploadView';
import TikzPreview from './view/TikZPreview.tsx';
import { useUndoHistory } from './controller/UseUndoHistory.tsx';

function App() {
  const { texDocument, error, loadFile } = useTexDocument();
  const {
    source,
    plotDetected,
    warnings,
    controls,
    loadSource,
    updateSource,
    setParameter,
    setTextParameter,
    setParameterVisibility,
    navigation,
  } = useTikzController();
  const {undo, redo, canUndo, canRedo} = useUndoHistory(source, updateSource);
  const activeBlock = navigation.activeBlock;  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const activeMarkRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (texDocument) loadSource(texDocument.content);
  }, [texDocument, loadSource]);

  // Keep the highlight backdrop scroll position synchronized with the textarea
  const handleEditorScroll = () => {
    if (!textareaRef.current || !backdropRef.current) return;
    backdropRef.current.scrollTop = textareaRef.current.scrollTop;
    backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
  };

  // Scroll the active tikzpicture block into view when navigating between blocks
  useEffect(() => {
    if (!textareaRef.current || !backdropRef.current || !activeMarkRef.current) return;
    const mark = activeMarkRef.current;
    const textarea = textareaRef.current;

    const targetTop = Math.max(0, mark.offsetTop - 40);
    textarea.scrollTo({ top: targetTop, behavior: 'smooth' });
    backdropRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [navigation.currentIndex, navigation.totalTikzPictures]);

  // Build highlighted segments for all \begin{tikzpicture}...\end{tikzpicture} blocks
  const highlightedContent = useMemo(() => {
    if (!source) return null;
    if (navigation.blocks.length === 0) return source;

    const segments: ReactNode[] = [];
    let cursor = 0;

    navigation.blocks.forEach((block) => {
      if (block.start > cursor) {
        segments.push(
          <span key={`text-${cursor}`}>{source.slice(cursor, block.start)}</span>,
        );
      }

      const isActive = block.index === navigation.currentIndex;
      segments.push(
        <mark
          key={`block-${block.index}`}
          ref={isActive ? activeMarkRef : null}
          className={
            isActive
              ? 'tikz-block-highlight tikz-block-active'
              : 'tikz-block-highlight tikz-block-inactive'
          }
        >
          {source.slice(block.start, block.end)}
        </mark>,
      );

      cursor = block.end;
    });

    if (cursor < source.length) {
      segments.push(<span key={`text-${cursor}`}>{source.slice(cursor)}</span>);
    }

    // Trailing newline prevents scroll height mismatch when source ends with \n
    if (source.endsWith('\n')) {
      segments.push('\n');
    }

    return segments;
  }, [source, navigation.blocks, navigation.currentIndex]);

  return (
    <main>
      <h2>TikZ Viewer</h2>

      <div className="layout">
        <div className="editor">
          <div className="editor-toolbar">
            <FileUploadView onFileSelected={loadFile} />

            <button type="button" onClick={() => downloadFile(source)}>
              Download TikZ
            </button>

            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(source)}
            >
              Copy TikZ
            </button>

            <button type="button" onClick={() => exportTikZ(source)}>
              Export TikZ
            </button>
            <button type="button" onClick={undo} disabled={!canUndo} title="Undo">
              Undo
            </button>
            <button type="button" onClick={redo} disabled={!canRedo} title="Redo">
              Redo
            </button>
          </div>

          {error && <p role="alert">{error}</p>}

          {navigation.totalTikzPictures > 0 && (
            <div className="navigation-controls">
              <button
                type="button"
                onClick={navigation.goToPrevious}
                disabled={!navigation.hasPrevious}
                aria-label="Previous tikzpicture"
              >
                ← Previous
              </button>
              <span className="navigation-status">
                TikZ Picture {navigation.currentIndex + 1} /{' '}
                {navigation.totalTikzPictures}
              </span>
              <button
                type="button"
                onClick={navigation.goToNext}
                disabled={!navigation.hasNext}
                aria-label="Next tikzpicture"
              >
                Next →
              </button>
            </div>
          )}

          <div className="code-editor-container">
            <div
              ref={backdropRef}
              className="code-highlight-backdrop"
              aria-hidden="true"
            >
              <div className="code-highlight-content">{highlightedContent}</div>
            </div>

            <textarea
              ref={textareaRef}
              className="code-textarea"
              value={source}
              onChange={(e) => updateSource(e.target.value)}
              onScroll={handleEditorScroll}
              placeholder="Paste TeX Here"
              cols={40}
              rows={30}
              spellCheck={false}
            />
          </div>
          <ParameterConfigurationPanel
            hasSource={source.trim() !== ''}
            plotDetected={plotDetected}
            controls={controls}
            onVisibilityChange={setParameterVisibility}
            currentBlockIndex={navigation.currentIndex}
            totalBlocks={navigation.totalTikzPictures}
          />
        </div>
        <div className="side-column">
          <TikzPreview source={source} block={activeBlock} />
          <ParameterPanel
            controls={controls}
            onChange={setParameter}
            onTextChange={setTextParameter}
            warnings={warnings}
            currentBlockIndex={navigation.currentIndex}
          />
        </div>
      </div>
    </main>
  );
}

export default App;