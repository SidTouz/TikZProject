import './App.css';
import { useEffect } from 'react'; 
import downloadFile from './model/DownloadFile.tsx';
import exportTikZ from './model/ExportTikZ.tsx';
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
        <h2>TikZ Viewer</h2>

        <div className="layout">
          <div className="editor">
            <div>
              <FileUploadView onFileSelected={loadFile} />
            
              <button type="button" onClick={() =>
              downloadFile(source)}>Download TikZ</button>
              
              
              <button type="button" onClick={() => 
              navigator.clipboard.writeText(source)}>Copy TikZ</button>
              
              
              <button type="button" onClick={() => 
              exportTikZ(source)}>Export TikZ</button>
            </div>

            {error && <p role="alert">{error}</p>}

            <textarea
              value ={source}
              onChange={(e) => loadSource(e.target.value)}
              placeholder='Paste TeX Here'
              cols = {40}
              rows = {30}
            />
          </div>
        
          <aside>
            <ParameterPanel
              hasSource={source.trim() !== ''}
              plotDetected={plotDetected}
              controls={controls}
              onChange={setParameter}
            />
          </aside>
        </div>
      </main>
    );
  }

  export default App;