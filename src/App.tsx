import './App.css';
import { useTexDocument } from './controllers/useTexDocument';
import { FileUploadView } from './views/FileUploadView';
import { TexPreviewView } from './views/TexPreviewView';

function App() {
    const { texDocument, error, loadFile } = useTexDocument();

    return (
        <main>
            <h1>TikZ Viewer</h1>
            <FileUploadView onFileSelected={loadFile} />
            {error && <p role="alert">{error}</p>}
            <TexPreviewView texDocument={texDocument} />
        </main>
    );
}

export default App;

// import { useState } from 'react';
// import './App.css';
//
// function App() {
//   return (
//     <>
//     <form id="filePaste">
//       <div>
//         <h3>Paste Tex Here</h3>
//         <textarea
//           name="paste tex"
//           id="paste"
//           cols={40}
//           rows={7}
//         />
//       </div>
//       <button type="submit">Upload tex</button>
//     </form>
//     <script src="upload_file.tsx"></script>
//     </>
//   );
// }
//
// export default App;
