import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const modules = [
  { id: "gateway", label: "API Gateway", kind: "boundary", x: 80, y: 210, detail: "HTTP entry point" },
  { id: "auth", label: "Authentication", kind: "service", x: 280, y: 70, detail: "Identity and sessions" },
  { id: "catalog", label: "Catalog", kind: "service", x: 280, y: 210, detail: "Domain entities" },
  { id: "orders", label: "Orders", kind: "service", x: 280, y: 350, detail: "Transactions" },
  { id: "database", label: "Postgres", kind: "store", x: 520, y: 210, detail: "System of record" },
  { id: "cache", label: "Redis", kind: "store", x: 520, y: 70, detail: "Session cache" },
  { id: "mail", label: "Mailhook", kind: "external", x: 520, y: 350, detail: "Email delivery" },
];

const relations = [
  ["gateway", "auth", "authenticate"],
  ["gateway", "catalog", "queries"],
  ["gateway", "orders", "commands"],
  ["auth", "cache", "reads/writes"],
  ["auth", "database", "persists"],
  ["catalog", "database", "reads/writes"],
  ["orders", "database", "reads/writes"],
  ["orders", "mail", "publishes"],
];

const portfolioProjects = [
  { name: "atlasbase", category: "Developer infrastructure", stack: "Rust", url: "https://github.com/Arax7X/atlasbase" },
  { name: "spreadwatch", category: "Developer infrastructure", stack: "Rust", url: "https://github.com/Arax7X/spreadwatch" },
  { name: "relaykit", category: "Developer infrastructure", stack: "Rust", url: "https://github.com/Arax7X/relaykit" },
  { name: "mailhook", category: "Developer infrastructure", stack: "Rust", url: "https://github.com/Arax7X/mailhook" },
  { name: "atlasgraph", category: "Interfaces", stack: "React", url: "https://github.com/Arax7X/atlasgraph" },
  { name: "atlas-chat", category: "Interfaces", stack: "Next.js", url: "https://github.com/Arax7X/atlas-chat" },
  { name: "atlas-splits", category: "Interfaces", stack: "Next.js / Python", url: "https://github.com/Arax7X/atlas-splits" },
  { name: "atlaspackages", category: "System tools", stack: "Bash / Arch", url: "https://github.com/Arax7X/atlaspackages" },
  { name: "sentinel-kit", category: "Defensive security", stack: "Rust / Linux", release: "v0.1.0", url: "https://github.com/Arax7X/sentinel-kit" },
  { name: "repo-shield", category: "Defensive security", stack: "Python / Supply chain", release: "v0.1.0", url: "https://github.com/Arax7X/repo-shield" },
  { name: "proc-lens", category: "Defensive security", stack: "Rust / Linux", release: "v0.1.0", url: "https://github.com/Arax7X/proc-lens" },
  { name: "packet-scope", category: "Defensive security", stack: "Python / PCAP", release: "v0.1.0", url: "https://github.com/Arax7X/packet-scope" },
  { name: "log-sentinel", category: "Defensive security", stack: "Python / Linux Logs", release: "v0.1.0", url: "https://github.com/Arax7X/log-sentinel" },
  { name: "event-fuse", category: "Defensive security", stack: "Python / Correlation", release: "v0.1.0", url: "https://github.com/Arax7X/event-fuse" },
  { name: "policy-lens", category: "Defensive security", stack: "Python / Authorization", release: "v0.1.0", url: "https://github.com/Arax7X/policy-lens" },
  { name: "container-lens", category: "Defensive security", stack: "Python / Containers", release: "v0.1.0", url: "https://github.com/Arax7X/container-lens" },
  { name: "kube-lens", category: "Defensive security", stack: "Python / Kubernetes", release: "v0.1.0", url: "https://github.com/Arax7X/kube-lens" },
];

function kindClass(kind) {
  return `node node-${kind}`;
}

function App() {
  const [selected, setSelected] = useState("gateway");
  const [family, setFamily] = useState("all");
  const [view, setView] = useState("overview");
  const [projectCategory, setProjectCategory] = useState("All");
  const selectedNode = modules.find((module) => module.id === selected);
  const edges = useMemo(() => {
    if (family === "all") return relations;
    if (family === "runtime") return relations.filter((relation) => ["authenticate", "queries", "commands", "reads/writes", "publishes"].includes(relation[2]));
    return relations;
  }, [family]);
  const visibleProjects = projectCategory === "All"
    ? portfolioProjects
    : portfolioProjects.filter((project) => project.category === projectCategory);

  return (
    <main>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">A</div>
          <div>
            <strong>AtlasGraph</strong>
            <span>Architecture map</span>
          </div>
        </div>

        <nav>
          <button className={view === "overview" ? "nav-active" : ""} onClick={() => setView("overview")}>Overview</button>
          <button className={view === "modules" ? "nav-active" : ""} onClick={() => setView("modules")}>Modules</button>
          <button className={view === "portfolio" ? "nav-active" : ""} onClick={() => setView("portfolio")}>Portfolio</button>
        </nav>

        <section className="filters">
          <label>Relation family</label>
          <select value={family} onChange={(event) => setFamily(event.target.value)}>
            <option value="all">All relations</option>
            <option value="runtime">Runtime flow</option>
          </select>
        </section>

        <div className="legend">
          <span><i className="dot boundary" /> Boundary</span>
          <span><i className="dot service" /> Service</span>
          <span><i className="dot store" /> Store</span>
          <span><i className="dot external" /> External</span>
        </div>
      </aside>

      <section className="workspace">
        <header>
          <div>
            <p>{view === "portfolio" ? "Portfolio / Published projects" : "Architecture / Atlas Commerce"}</p>
            <h1>{view === "portfolio" ? "Project showcase" : "System overview"}</h1>
          </div>
          <div className="actions">
            <button className="icon-button" aria-label="Zoom out">−</button>
            <button className="icon-button" aria-label="Zoom in">+</button>
            <button className="export-button">Export SVG</button>
          </div>
        </header>

        <div className={view === "portfolio" ? "canvas portfolio-canvas" : "canvas"}>
          {view === "portfolio" ? (
            <>
              <section className="project-toolbar">
                {["All", "Defensive security", "Developer infrastructure", "Interfaces", "System tools"].map((category) => (
                  <button
                    key={category}
                    className={projectCategory === category ? "active" : ""}
                    onClick={() => setProjectCategory(category)}
                  >
                    {category}
                  </button>
                ))}
              </section>
              <section className="project-grid">
              {visibleProjects.map((project) => (
                <a className="project-card" href={project.url} target="_blank" rel="noreferrer" key={project.name}>
                  <div className="project-card-top">
                    <span className="project-dot" />
                    <strong>{project.name}</strong>
                  </div>
                  <p>{project.category}</p>
                  <span className="project-stack">{project.stack}</span>
                  {project.release && <span className="project-release">{project.release}</span>}
                </a>
              ))}
              </section>
            </>
          ) : (
            <>
          <svg viewBox="0 0 720 520" role="img" aria-label="Architecture relationship graph">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#6e7c92" />
              </marker>
            </defs>
            {edges.map(([from, to, label]) => {
              const source = modules.find((module) => module.id === from);
              const target = modules.find((module) => module.id === to);
              const sx = source.x + 80;
              const sy = source.y + 34;
              const tx = target.x - 10;
              const ty = target.y + 34;
              return (
                <g key={`${from}-${to}`}>
                  <path d={`M ${sx} ${sy} C ${(sx + tx) / 2} ${sy}, ${(sx + tx) / 2} ${ty}, ${tx} ${ty}`} fill="none" stroke="#6e7c92" strokeWidth="1.5" markerEnd="url(#arrow)" />
                  <text x={(sx + tx) / 2} y={(sy + ty) / 2 - 8} textAnchor="middle" className="edge-label">{label}</text>
                </g>
              );
            })}
            {modules.map((module) => (
              <g key={module.id} className={selected === module.id ? "selected" : ""} onClick={() => setSelected(module.id)} role="button" tabIndex="0">
                <rect className={kindClass(module.kind)} x={module.x} y={module.y} rx="10" width="160" height="68" />
                <circle className={`node-dot ${module.kind}`} cx={module.x + 22} cy={module.y + 26} r="6" />
                <text x={module.x + 38} y={module.y + 23} className="node-title">{module.label}</text>
                <text x={module.x + 38} y={module.y + 43} className="node-detail">{module.detail}</text>
              </g>
            ))}
          </svg>

          <section className="inspector">
            <div className="inspector-heading">
              <span>Selected module</span>
              <button aria-label="Close details">×</button>
            </div>
            <h2>{selectedNode.label}</h2>
            <p>{selectedNode.detail}</p>
            <dl>
              <div><dt>Kind</dt><dd>{selectedNode.kind}</dd></div>
              <div><dt>Relations</dt><dd>{relations.filter(([from, to]) => from === selected || to === selected).length}</dd></div>
              <div><dt>Status</dt><dd><span className="status">Healthy</span></dd></div>
            </dl>
          </section>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
