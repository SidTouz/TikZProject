import { useState } from 'react';
import './App.css';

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
    <script src="upload_file.tsx"></script>
    </>
  );
}

export default App;
