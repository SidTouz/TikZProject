import './App.css';
import { useEffect } from 'react'; 
import downloadFile from './download_file';
import { useTexDocument } from './controller/TexDocumentController';
import { useTikzController } from './controller/useTikzController';
import ParameterPanel from './view/ParameterPanel';
import { FileUploadView } from './view/FileUploadView';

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