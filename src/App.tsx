import './App.css';
import { useEffect } from 'react'; 
import downloadFile from './model/DownloadFile.tsx';
import exportFile from './model/ExportFile.tsx';
import { useTexDocument } from './controller/TexDocumentController';
import { useTikzController } from './controller/useTikzController';
import ParameterPanel from './view/ParameterPanel';
import { FileUploadView } from './view/FileUploadView';

function App() {
  const { texDocument, error, loadFile } = useTexDocument();
  const { source, plotDetected, controls, loadSource, setParameter } = useTikzController();
  useEffect(() => {
  if (texDocument) loadSource(texDocument.content);
}, [texDocument, loadSource]);
  return (
      <main>
        <h1>TikZ Viewer</h1>
            <FileUploadView onFileSelected={loadFile} />
            {error && <p role="alert">{error}</p>}

            <textarea
              value ={source}
              onChange={(e) => loadSource(e.target.value)}
              placeholder='Paste TeX Here'
              cols = {60}
              rows = {60}
              />
            <form id="fileDownload">
              <button type="button" onClick={() =>
              downloadFile(source)}>Download tex</button>
            </form>
            <form id="codeCopy">
              <button type="button" onClick={() => 
              navigator.clipboard.writeText(source)}>Copy tex</button>
            </form>
            <form id="codeExport">
              <button type="button" onClick={() => 
              exportFile(source)}>Export tex</button>
            </form>
            <ParameterPanel
              hasSource={source.trim() !== ''}
              plotDetected={plotDetected}
              controls={controls}
              onChange={setParameter}
            />
      </main>
    );
  }

  export default App;