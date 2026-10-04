import './App.css';
import downloadFile from './download_file'; //import function for downloading files locally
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

    </>
  );
}

export default App;
