import { useEffect, useMemo, useRef, useState } from "react";
import {
  KINDS,
  NODE_HEIGHT,
  NODE_WIDTH,
  RELATION_TYPES,
  canvasFor,
  clampZoom,
  connectionsOf,
  edgeGeometry,
  fileNameFor,
  findCycles,
  findOrphans,
  parseGraph,
  relationsFor,
  sampleGraph,
  toStandaloneSvg,
  toMermaid,
  viewBoxFor,
} from "./graph.js";
import { CATEGORIES, fallbackProjects, filterProjects, loadPortfolio } from "./portfolio.js";

function readText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The file couldn't be read."));
    reader.readAsText(file);
  });
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Graph({ graph, relations, selected, onSelect, zoom }) {
  const byId = useMemo(() => new Map(graph.modules.map((m) => [m.id, m])), [graph]);
  const canvas = canvasFor(graph);
  const related = selected
    ? new Set(graph.relations.flatMap((r) => (r.from === selected || r.to === selected ? [r.from, r.to] : [])))
    : null;
  return (
    <svg viewBox={viewBoxFor(zoom, canvas)} role="group" aria-label={`${graph.name} architecture graph`}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#6e7c92" />
        </marker>
      </defs>
      {relations.map((r) => {
        const g = edgeGeometry(byId.get(r.from), byId.get(r.to));
        const active = selected && (r.from === selected || r.to === selected);
        return (
          <g key={`${r.from}-${r.to}-${r.label}`} className={`edge edge-${r.type}${active ? " edge-active" : ""}`} data-testid="edge">
            <path d={g.d} markerEnd="url(#arrow)" />
            {r.label && <text x={g.label.x} y={g.label.y} textAnchor="middle" className="edge-label">{r.label}</text>}
          </g>
        );
      })}
      {graph.modules.map((m) => {
        const dim = related && !related.has(m.id);
        return (
          <g
            key={m.id}
            className={`module${selected === m.id ? " selected" : ""}${dim ? " dimmed" : ""}`}
            onClick={() => onSelect(m.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(m.id);
              }
            }}
            role="button"
            tabIndex={0}
            aria-pressed={selected === m.id}
            aria-label={`${m.label}, ${m.kind}`}
          >
            <rect className={`node node-${m.kind}`} x={m.x} y={m.y} rx="10" width={NODE_WIDTH} height={NODE_HEIGHT} />
            <circle className={`node-dot ${m.kind}`} cx={m.x + 22} cy={m.y + 26} r="6" />
            <text x={m.x + 38} y={m.y + 30} className="node-title">{m.label}</text>
            <text x={m.x + 38} y={m.y + 48} className="node-detail">{m.detail}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Inspector({ graph, id, onClose, onSelect }) {
  const module = graph.modules.find((m) => m.id === id);
  if (!module) return null;
  const { incoming, outgoing } = connectionsOf(graph, id);
  const row = (r, dir) => (
    <li key={`${dir}-${r.other.id}-${r.label}`}>
      <button onClick={() => onSelect(r.other.id)}>
        <span className="conn-dir">{dir === "in" ? "←" : "→"}</span> {r.other.label}
        {r.label && <em>{r.label}</em>}
      </button>
    </li>
  );
  return (
    <section className="inspector" aria-label="Module details">
      <div className="inspector-heading">
        <span>Selected module</span>
        <button aria-label="Close details" onClick={onClose}>×</button>
      </div>
      <h2>{module.label}</h2>
      {module.detail && <p>{module.detail}</p>}
      <dl>
        <div><dt>Kind</dt><dd>{module.kind}</dd></div>
        <div><dt>Incoming</dt><dd>{incoming.length}</dd></div>
        <div><dt>Outgoing</dt><dd>{outgoing.length}</dd></div>
      </dl>
      {incoming.length + outgoing.length > 0 && (
        <ul className="connections">
          {incoming.map((r) => row(r, "in"))}
          {outgoing.map((r) => row(r, "out"))}
        </ul>
      )}
    </section>
  );
}

function ModulesTable({ graph, onOpen }) {
  return (
    <table className="modules-table">
      <thead>
        <tr><th>Module</th><th>Kind</th><th>Description</th><th>In</th><th>Out</th></tr>
      </thead>
      <tbody>
        {graph.modules.map((m) => {
          const { incoming, outgoing } = connectionsOf(graph, m.id);
          return (
            <tr key={m.id}>
              <td><button className="link-button" onClick={() => onOpen(m.id)}><i className={`dot ${m.kind}`} />{m.label}</button></td>
              <td>{m.kind}</td>
              <td>{m.detail}</td>
              <td>{incoming.length}</td>
              <td>{outgoing.length}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Portfolio({ portfolio }) {
  const [category, setCategory] = useState("All");
  const visible = filterProjects(portfolio.projects, category);
  return (
    <>
      <section className="project-toolbar" aria-label="Filter projects">
        {CATEGORIES.map((c) => (
          <button key={c} className={category === c ? "active" : ""} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </section>
      <section className="project-grid">
        {visible.map((p) => (
          <a className="project-card" href={p.url} target="_blank" rel="noreferrer" key={p.name}>
            <div className="project-card-top"><span className="project-dot" /><strong>{p.name}</strong></div>
            <p>{p.category}</p>
            {p.stack.map((s) => <span className="project-stack" key={s}>{s}</span>)}
            {p.release && <span className="project-release">{p.release}</span>}
          </a>
        ))}
      </section>
      {!portfolio.live && <p className="note">Showing the offline project list.</p>}
    </>
  );
}

export default function App({ initialGraph = sampleGraph, portfolioLoader = loadPortfolio }) {
  const [graph, setGraph] = useState(initialGraph);
  const [selected, setSelected] = useState(initialGraph.modules[0]?.id ?? null);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [type, setType] = useState("all");
  const [view, setView] = useState("overview");
  const [zoom, setZoom] = useState(1);
  const [message, setMessage] = useState("");
  const [portfolio, setPortfolio] = useState({ projects: fallbackProjects, live: false });
  const fileInput = useRef(null);

  useEffect(() => {
    let cancelled = false;
    portfolioLoader().then((p) => !cancelled && setPortfolio(p));
    return () => { cancelled = true; };
  }, [portfolioLoader]);

  const relations = relationsFor(graph, type);

  const select = (id) => {
    setSelected(id);
    setInspectorOpen(true);
    setView("overview");
  };

  const importFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = parseGraph(await readText(file));
      setGraph(next);
      setSelected(next.modules[0].id);
      setType("all");
      setZoom(1);
      setView("overview");
      const circles = findCycles(next).length;
      const alone = findOrphans(next).length;
      setMessage(`Loaded ${next.name}: ${next.modules.length} modules, ${next.relations.length} relations.${circles ? ` Circular dependencies found: ${circles}.` : ""}${alone ? ` Unconnected modules: ${alone}.` : ""}`);
    } catch (error) {
      setMessage(`Couldn't load ${file.name}: ${error.message}`);
    }
  };

  const isGraphView = view !== "portfolio";

  return (
    <main>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">A</div>
          <div><strong>AtlasGraph</strong><span>Architecture map</span></div>
        </div>

        <nav aria-label="Views">
          {[["overview", "Overview"], ["modules", "Modules"], ["portfolio", "Portfolio"]].map(([id, label]) => (
            <button key={id} className={view === id ? "nav-active" : ""} aria-current={view === id ? "page" : undefined} onClick={() => setView(id)}>{label}</button>
          ))}
        </nav>

        {isGraphView && (
          <>
            <section className="filters">
              <label htmlFor="relation-type">Relations</label>
              <select id="relation-type" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="all">All relations</option>
                {Object.entries(RELATION_TYPES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </section>
            <div className="legend">
              {KINDS.map((k) => <span key={k}><i className={`dot ${k}`} /> {k[0].toUpperCase() + k.slice(1)}</span>)}
            </div>
            <section className="filters">
              <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={importFile} data-testid="file-input" />
              <button className="side-button" onClick={() => fileInput.current?.click()}>Import JSON</button>
              {graph !== sampleGraph && (
                <button className="side-button" onClick={() => { setGraph(sampleGraph); setSelected(sampleGraph.modules[0].id); setMessage("Back to the sample graph."); }}>Load sample</button>
              )}
            </section>
          </>
        )}
      </aside>

      <section className="workspace">
        <header>
          <div>
            <p>{view === "portfolio" ? "Portfolio / Published projects" : `Architecture / ${graph.name}`}</p>
            <h1>{view === "portfolio" ? "Project showcase" : view === "modules" ? "Modules" : "System overview"}</h1>
          </div>
          {view === "overview" && (
            <div className="actions">
              <button className="icon-button" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((z) => clampZoom(z - 0.25))}>−</button>
              <span className="zoom-level" aria-live="polite">{Math.round(zoom * 100)}%</span>
              <button className="icon-button" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom((z) => clampZoom(z + 0.25))}>+</button>
              <button className="export-button" onClick={() => download(fileNameFor(graph.name), toStandaloneSvg(graph, relations), "image/svg+xml")}>Export SVG</button>
              <button className="export-button" onClick={() => download(fileNameFor(graph.name).replace(/svg$/, "mmd"), toMermaid(graph, relations), "text/plain")}>Export Mermaid</button>
            </div>
          )}
        </header>

        {message && <p className="message" role="status">{message}</p>}

        <div className={view === "overview" ? "canvas" : "canvas page-canvas"}>
          {view === "overview" && (
            <>
              <Graph graph={graph} relations={relations} selected={selected} onSelect={select} zoom={zoom} />
              {inspectorOpen && <Inspector graph={graph} id={selected} onClose={() => setInspectorOpen(false)} onSelect={select} />}
            </>
          )}
          {view === "modules" && <ModulesTable graph={graph} onOpen={select} />}
          {view === "portfolio" && <Portfolio portfolio={portfolio} />}
        </div>
      </section>
    </main>
  );
}
