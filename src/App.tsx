import './App.css';
import { useTikzController } from './controller/useTikzController';
import ParameterPanel from './view/ParameterPanel';

function App() {
  const c = useTikzController();

  return (
    <div className="layout">
      <main className="editor">
        <h3>Paste Tex Here</h3>
        <input
          type="file"
          accept=".tex"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) c.loadFile(file);
          }}
        />
        <textarea
          name="paste tex"
          id="paste"
          cols={40}
          rows={20}
          value={c.source}
          onChange={(e) => c.loadSource(e.target.value)}
        />
      </main>

      <ParameterPanel
        hasSource={c.source.trim() !== ''}
        plotDetected={c.plotDetected}
        controls={c.controls}
        onChange={c.setParameter}
      />
    </div>
  );
}

export default App;