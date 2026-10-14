import './App.css';
import downloadFile from './model/DownloadFile.tsx'; //import function for downloading files locally
import exportFile from './model/ExportFile.tsx'; //import function for exporting files to OverLeaf
//import { useTexDocument } from './controllers/useTexDocument';
//import { FileUploadView } from './views/FileUploadView';
//import { TexPreviewView } from './views/TexPreviewView';

//function App() {
//    const { texDocument, error, loadFile } = useTexDocument();

//    return (
//        <main>
//            <h1>TikZ Viewer</h1>
//            <FileUploadView onFileSelected={loadFile} />
//            {error && <p role="alert">{error}</p>}
//            <TexPreviewView texDocument={texDocument} />
//        </main>
//    );
//}
function App() {
return (
    <>
    <form id="filePaste">
      <div>
        <h3>Paste Tex Here</h3>
        <textarea
          name="paste tex"
          id="paste"
          cols={40}
          rows={7}
        />
      </div>
      <button type="submit">Upload tex</button>
    </form>
    {/* use imported function to locally download code in the textarea as .tex file
        when download button is pressed */}
    <form id="fileDownload">
      <button type="button" onClick={() =>
      downloadFile((document.getElementById('paste') as 
      HTMLTextAreaElement).value)}>Download tex</button>
    </form>
    {/* Copy code currently in textarea to user's system clipboard */}
    <form id="codeCopy">
      <button type="button" onClick={() => 
      navigator.clipboard.writeText((document.getElementById('paste') as 
      HTMLTextAreaElement).value)}>Copy tex</button>
    </form>
    {/* Export code currently in textarea to OverLeaf as .tex file */}
    <form id="codeExport">
      <button type="button" onClick={() => 
      exportFile((document.getElementById('paste') as 
      HTMLTextAreaElement).value)}>Export tex</button>
    </form>
    </>
  );
}

export default App;
