// Pure graph logic: data model, validation, layout geometry and SVG export.

export const KINDS = ["boundary", "service", "store", "external"];

export const RELATION_TYPES = {
  request: "Requests",
  data: "Data access",
  event: "Events",
};

export const NODE_WIDTH = 160;
export const NODE_HEIGHT = 68;
export const CANVAS = { width: 720, height: 520 };

export const KIND_COLORS = {
  boundary: { fill: "#111c30", dot: "#79a7ff" },
  service: { fill: "#10251f", dot: "#61d6a8" },
  store: { fill: "#211a31", dot: "#c89bf5" },
  external: { fill: "#2a2317", dot: "#f2bd62" },
};

export const sampleGraph = {
  name: "Atlas Commerce",
  modules: [
    { id: "gateway", label: "API Gateway", kind: "boundary", x: 40, y: 210, detail: "HTTP entry point" },
    { id: "auth", label: "Authentication", kind: "service", x: 280, y: 70, detail: "Identity and sessions" },
    { id: "catalog", label: "Catalog", kind: "service", x: 280, y: 210, detail: "Domain entities" },
    { id: "orders", label: "Orders", kind: "service", x: 280, y: 350, detail: "Transactions" },
    { id: "cache", label: "Redis", kind: "store", x: 520, y: 70, detail: "Session cache" },
    { id: "database", label: "Postgres", kind: "store", x: 520, y: 210, detail: "System of record" },
    { id: "mail", label: "Mailhook", kind: "external", x: 520, y: 350, detail: "Email delivery" },
  ],
  relations: [
    { from: "gateway", to: "auth", label: "authenticate", type: "request" },
    { from: "gateway", to: "catalog", label: "queries", type: "request" },
    { from: "gateway", to: "orders", label: "commands", type: "request" },
    { from: "auth", to: "cache", label: "reads/writes", type: "data" },
    { from: "auth", to: "database", label: "persists", type: "data" },
    { from: "catalog", to: "database", label: "reads/writes", type: "data" },
    { from: "orders", to: "database", label: "reads/writes", type: "data" },
    { from: "orders", to: "mail", label: "publishes", type: "event" },
  ],
};

export function relationsFor(graph, type = "all") {
  if (type === "all") return graph.relations;
  return graph.relations.filter((r) => r.type === type);
}

export function connectionsOf(graph, id) {
  const byId = new Map(graph.modules.map((m) => [m.id, m]));
  const incoming = graph.relations.filter((r) => r.to === id).map((r) => ({ ...r, other: byId.get(r.from) }));
  const outgoing = graph.relations.filter((r) => r.from === id).map((r) => ({ ...r, other: byId.get(r.to) }));
  return { incoming, outgoing };
}

// Every module that needs this one, directly or through others, nearest first:
// what can break when it fails. Events are left out, because a publisher does
// not wait for who listens.
export function dependentsOf(graph, id) {
  const callers = new Map(graph.modules.map((m) => [m.id, []]));
  for (const r of graph.relations) if (r.type !== "event") callers.get(r.to).push(r.from);
  const seen = new Set([id]);
  const queue = [id];
  for (const current of queue) {
    for (const from of callers.get(current) ?? []) {
      if (seen.has(from)) continue;
      seen.add(from);
      queue.push(from);
    }
  }
  return queue.slice(1);
}

// Picks the facing sides of two nodes and returns a smooth curve between them.
export function edgeGeometry(source, target, shift = 0) {
  const sc = { x: source.x + NODE_WIDTH / 2, y: source.y + NODE_HEIGHT / 2 };
  const tc = { x: target.x + NODE_WIDTH / 2, y: target.y + NODE_HEIGHT / 2 };
  const dx = tc.x - sc.x;
  const dy = tc.y - sc.y;
  let start, end, d;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const dir = Math.sign(dx) || 1;
    start = { x: sc.x + (dir * NODE_WIDTH) / 2, y: sc.y + shift };
    end = { x: tc.x - (dir * NODE_WIDTH) / 2 - dir * 8, y: tc.y + shift };
    const mx = (start.x + end.x) / 2;
    d = `M ${start.x} ${start.y} C ${mx} ${start.y}, ${mx} ${end.y}, ${end.x} ${end.y}`;
  } else {
    const dir = Math.sign(dy) || 1;
    start = { x: sc.x + shift, y: sc.y + (dir * NODE_HEIGHT) / 2 };
    end = { x: tc.x + shift, y: tc.y - (dir * NODE_HEIGHT) / 2 - dir * 8 };
    const my = (start.y + end.y) / 2;
    d = `M ${start.x} ${start.y} C ${start.x} ${my}, ${end.x} ${my}, ${end.x} ${end.y}`;
  }
  // Sideways lines already moved apart; for up-and-down lines the labels need it too.
  const down = Math.abs(dx) < Math.abs(dy) ? shift : 0;
  return { d, start, end, label: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 - 8 + down } };
}

// Geometry for each relation. Relations between the same two modules, in either
// direction, are spread out so that neither line nor label hides another.
export function edgesFor(graph, relations) {
  const byId = new Map(graph.modules.map((m) => [m.id, m]));
  const pair = (r) => JSON.stringify([r.from, r.to].sort());
  const total = new Map();
  for (const r of relations) total.set(pair(r), (total.get(pair(r)) ?? 0) + 1);
  const placed = new Map();
  return relations.map((r) => {
    const key = pair(r);
    const n = placed.get(key) ?? 0;
    placed.set(key, n + 1);
    const spread = Math.min(18, (NODE_HEIGHT - 16) / Math.max(1, total.get(key) - 1));
    return edgeGeometry(byId.get(r.from), byId.get(r.to), (n - (total.get(key) - 1) / 2) * spread);
  });
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;

export function clampZoom(zoom, max = ZOOM_MAX) {
  return Math.min(max, Math.max(ZOOM_MIN, Math.round(zoom * 100) / 100));
}

// A large graph is drawn small to fit, so it may be zoomed further in: up to
// twice the size at which a graph that fills the default canvas is drawn.
export function zoomMax(canvas = CANVAS) {
  return Math.ceil(Math.max(1, canvas.width / CANVAS.width, canvas.height / CANVAS.height) * ZOOM_MAX);
}

// The next zoom in or out: quarters up to 200%, then by half as much again,
// so that a very large graph does not take a hundred clicks.
export function zoomStep(zoom, direction, max = ZOOM_MAX) {
  if (direction > 0) return clampZoom(zoom < ZOOM_MAX ? zoom + 0.25 : zoom * 1.5, max);
  return clampZoom(zoom > ZOOM_MAX ? Math.max(ZOOM_MAX, zoom / 1.5) : zoom - 0.25, max);
}

// How far the view can be moved from the centre before it leaves the canvas.
export function clampPan(pan, zoom, canvas = CANVAS) {
  const limit = (size) => Math.max(0, (size - size / zoom) / 2);
  const within = (n, max) => Math.min(max, Math.max(-max, n));
  return { x: within(pan.x, limit(canvas.width)), y: within(pan.y, limit(canvas.height)) };
}

// Zooms around the centre of the canvas, then moves by pan.
export function viewBoxFor(zoom, canvas = CANVAS, pan = { x: 0, y: 0 }) {
  const w = canvas.width / zoom;
  const h = canvas.height / zoom;
  const moved = clampPan(pan, zoom, canvas);
  const x = (canvas.width - w) / 2 + moved.x;
  const y = (canvas.height - h) / 2 + moved.y;
  return [x, y, w, h].map((n) => Math.round(n * 100) / 100).join(" ");
}

// The pan that shows a module: unchanged when all of it is in view already,
// otherwise with the module in the middle.
export function panTo(module, zoom, canvas = CANVAS, pan = { x: 0, y: 0 }) {
  const [x, y, w, h] = viewBoxFor(zoom, canvas, pan).split(" ").map(Number);
  if (module.x >= x && module.y >= y && module.x + NODE_WIDTH <= x + w && module.y + NODE_HEIGHT <= y + h) return pan;
  return clampPan({ x: module.x + NODE_WIDTH / 2 - canvas.width / 2, y: module.y + NODE_HEIGHT / 2 - canvas.height / 2 }, zoom, canvas);
}

// Canvas size that fits every node, never smaller than the default.
export function canvasFor(graph) {
  const right = Math.max(...graph.modules.map((m) => m.x + NODE_WIDTH)) + 40;
  const bottom = Math.max(...graph.modules.map((m) => m.y + NODE_HEIGHT)) + 40;
  return { width: Math.max(CANVAS.width, right), height: Math.max(CANVAS.height, bottom) };
}

// Gives a position to each module that has none: in columns from left to right,
// each module to the right of the ones that point at it. Circles are cut where
// they close. Placed modules stay put, and the others go below them.
export function placeModules(modules, relations) {
  const free = modules.filter((m) => m.x == null);
  if (!free.length) return modules;
  const freeIds = new Set(free.map((m) => m.id));
  const next = new Map(free.map((m) => [m.id, new Set()]));
  for (const r of relations) if (freeIds.has(r.from) && freeIds.has(r.to)) next.get(r.from).add(r.to);

  const state = new Map();
  const order = [];
  const before = new Map(free.map((m) => [m.id, []]));
  const visit = (id) => {
    state.set(id, "open");
    for (const to of next.get(id)) {
      if (state.get(to) === "open") continue;
      before.get(to).push(id);
      if (!state.has(to)) visit(to);
    }
    state.set(id, "done");
    order.unshift(id);
  };
  // Start where nothing points, so that the arrows run rightwards.
  const targets = new Set([...next.values()].flatMap((set) => [...set]));
  for (const m of [...free.filter((m) => !targets.has(m.id)), ...free]) if (!state.has(m.id)) visit(m.id);

  const column = new Map();
  for (const id of order) column.set(id, Math.max(0, ...before.get(id).map((from) => column.get(from) + 1)));
  const columns = [];
  for (const m of free) (columns[column.get(m.id)] ??= []).push(m.id);

  // Sorting by where the callers are keeps most lines from crossing.
  const row = new Map();
  const tallest = Math.max(...columns.map((c) => c.length));
  for (const ids of columns) {
    const wanted = (id) => {
      const rows = before.get(id).map((from) => row.get(from));
      return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : (tallest - 1) / 2;
    };
    ids.sort((a, b) => wanted(a) - wanted(b));
    ids.forEach((id, i) => row.set(id, i + (tallest - ids.length) / 2));
  }

  const top = Math.max(0, ...modules.filter((m) => m.x != null).map((m) => m.y + NODE_HEIGHT)) + 40;
  return modules.map((m) => (m.x != null ? m : { ...m, x: 40 + column.get(m.id) * 240, y: top + row.get(m.id) * 110 }));
}

// Validates a graph loaded from JSON. Throws an Error with a readable message.
export function parseGraph(input) {
  let data = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch {
      throw new Error("The file isn't valid JSON.");
    }
  }
  if (!data || typeof data !== "object") throw new Error("Expected an object with modules and relations.");
  if (!Array.isArray(data.modules) || data.modules.length === 0) throw new Error("\"modules\" must be a non-empty list.");
  if (data.modules.length > 200) throw new Error("A graph can have at most 200 modules.");

  const ids = new Set();
  const modules = data.modules.map((m, i) => {
    const where = `Module ${i + 1}`;
    if (!m || typeof m.id !== "string" || !m.id.trim()) throw new Error(`${where} needs an "id".`);
    if (ids.has(m.id)) throw new Error(`Module id "${m.id}" is used twice.`);
    ids.add(m.id);
    const kind = m.kind ?? "service";
    if (!KINDS.includes(kind)) throw new Error(`${where} has kind "${kind}"; use one of ${KINDS.join(", ")}.`);
    // A module with neither is placed automatically; only one of the two is a mistake.
    const placed = m.x != null || m.y != null;
    if (placed && (!Number.isFinite(m.x) || !Number.isFinite(m.y))) throw new Error(`${where} needs numeric "x" and "y".`);
    // Anything outside this would be off the canvas or make it unusably large.
    if (placed && [m.x, m.y].some((n) => n < 0 || n > 10000)) throw new Error(`${where}: "x" and "y" must be between 0 and 10000.`);
    return {
      id: m.id,
      label: String(m.label ?? m.id),
      kind,
      x: m.x,
      y: m.y,
      detail: String(m.detail ?? ""),
    };
  });

  if (data.relations != null && !Array.isArray(data.relations)) throw new Error("\"relations\" must be a list.");
  const relations = (data.relations ?? []).map((r, i) => {
    const rel = Array.isArray(r) ? { from: r[0], to: r[1], label: r[2], type: r[3] } : r;
    const where = `Relation ${i + 1}`;
    if (!ids.has(rel?.from)) throw new Error(`${where} starts at unknown module "${rel?.from}".`);
    if (!ids.has(rel?.to)) throw new Error(`${where} ends at unknown module "${rel?.to}".`);
    if (rel.from === rel.to) throw new Error(`${where} connects "${rel.from}" to itself.`);
    const type = rel.type ?? "request";
    if (!Object.hasOwn(RELATION_TYPES, type)) throw new Error(`${where} has type "${type}"; use one of ${Object.keys(RELATION_TYPES).join(", ")}.`);
    return { from: rel.from, to: rel.to, label: String(rel.label ?? ""), type };
  });

  return { name: String(data.name ?? "Imported graph"), modules: placeModules(modules, relations), relations };
}

// Rough width of a character, as a share of the font size.
function charWidth(c) {
  if (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u.test(c)) return 1;
  if (/[MW@%]/.test(c)) return 0.95;
  if (/[ .,:;'!|ijlI()\[\]/-]/.test(c)) return 0.3;
  if (/[frt]/.test(c)) return 0.4;
  if (/\p{Lu}/u.test(c)) return 0.7;
  return 0.56;
}

// Shortens text with an ellipsis so that it stays inside its module box.
export function fitText(text, fontSize) {
  const room = (NODE_WIDTH - 40) / fontSize;
  const chars = Array.from(text);
  if (chars.reduce((sum, c) => sum + charWidth(c), 0) <= room) return text;
  let used = charWidth("…") + 0.4;
  let kept = "";
  for (const c of chars) {
    used += charWidth(c);
    if (used > room) break;
    kept += c;
  }
  return `${kept.trimEnd()}…`;
}

function esc(value) {
  // XML does not allow most control characters, even escaped.
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// A self-contained SVG file (no external CSS) of the graph with the given relations.
export function toStandaloneSvg(graph, relations = graph.relations) {
  const { width, height } = canvasFor(graph);
  const font = "font-family=\"Inter, -apple-system, Segoe UI, sans-serif\"";
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(graph.name)}">`,
    `<title>${esc(graph.name)}</title>`,
    `<rect width="100%" height="100%" fill="#091422"/>`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#6e7c92"/></marker></defs>`,
  ];
  const edges = edgesFor(graph, relations);
  for (const [i, r] of relations.entries()) {
    const g = edges[i];
    // The same line styles as on screen, or the types cannot be told apart.
    const line = r.type === "data" ? 'stroke="#6e7c92" stroke-dasharray="5 4"' : r.type === "event" ? 'stroke="#b38a45"' : 'stroke="#6e7c92"';
    parts.push(`<path d="${g.d}" fill="none" ${line} stroke-width="1.5" marker-end="url(#arrow)"/>`);
    if (r.label) parts.push(`<text x="${g.label.x}" y="${g.label.y}" text-anchor="middle" fill="#7f91a6" font-size="10" paint-order="stroke" stroke="#091422" stroke-width="4" stroke-linejoin="round" ${font}>${esc(r.label)}</text>`);
  }
  for (const m of graph.modules) {
    const c = KIND_COLORS[m.kind];
    parts.push(
      `<g><title>${esc(m.detail ? `${m.label}: ${m.detail}` : m.label)}</title><rect x="${m.x}" y="${m.y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="10" fill="${c.fill}" stroke="#35506b" stroke-width="1.5"/>`,
      `<circle cx="${m.x + 22}" cy="${m.y + 26}" r="6" fill="${c.dot}"/>`,
      `<text x="${m.x + 38}" y="${m.y + 30}" fill="#e6edf5" font-size="13" font-weight="650" ${font}>${esc(fitText(m.label, 13))}</text>`,
      m.detail ? `<text x="${m.x + 38}" y="${m.y + 48}" fill="#8395a8" font-size="10" ${font}>${esc(fitText(m.detail, 10))}</text>` : "",
      `</g>`,
    );
  }
  parts.push("</svg>");
  return parts.filter(Boolean).join("\n");
}

// Text that GitHub and many wikis draw as a diagram. Module ids are replaced, so
// no id can break the syntax.
export function toMermaid(graph, relations = graph.relations) {
  const ids = new Map(graph.modules.map((m, i) => [m.id, `m${i}`]));
  const clean = (text) => String(text).replace(/["|<>\r\n]+/g, " ").trim();
  return [
    "flowchart LR",
    // Mermaid refuses a diagram with empty quotes, so a blank name falls back.
    ...graph.modules.map((m) => `  ${ids.get(m.id)}["${clean(m.label) || clean(m.id) || ids.get(m.id)}"]`),
    // Data access and events are dotted, so they stand apart from requests.
    ...relations.map((r) => `  ${ids.get(r.from)} ${r.type === "data" || r.type === "event" ? "-.->" : "-->"}${clean(r.label) ? `|"${clean(r.label)}"|` : ""} ${ids.get(r.to)}`),
  ].join("\n") + "\n";
}

// Modules that nothing connects to or from, often a forgotten relation or dead code.
export function findOrphans(graph) {
  const used = new Set(graph.relations.flatMap((r) => [r.from, r.to]));
  return graph.modules.filter((m) => !used.has(m.id)).map((m) => m.id);
}

// One list of module ids per circle found, such as ["a", "b"] for a -> b -> a.
export function findCycles(graph) {
  // A set, so that two relations between the same modules do not count a circle twice.
  const next = new Map(graph.modules.map((m) => [m.id, new Set()]));
  // Events are left out here too: answering with one does not make the sender depend back.
  for (const r of graph.relations) if (r.type !== "event") next.get(r.from).add(r.to);
  const state = new Map();
  const path = [];
  const cycles = [];
  const visit = (id) => {
    state.set(id, "open");
    path.push(id);
    for (const to of next.get(id)) {
      if (state.get(to) === "open") cycles.push(path.slice(path.indexOf(to)));
      else if (!state.has(to)) visit(to);
    }
    path.pop();
    state.set(id, "done");
  };
  for (const m of graph.modules) if (!state.has(m.id)) visit(m.id);
  return cycles;
}

// Names the modules in the first few circles, such as "Orders → Payments → Orders".
export function describeCycles(graph, cycles, shown = 3) {
  const label = new Map(graph.modules.map((m) => [m.id, m.label]));
  const text = cycles.slice(0, shown).map((ids) => [...ids, ids[0]].map((id) => label.get(id)).join(" → ")).join("; ");
  return cycles.length > shown ? `${text}; and ${cycles.length - shown} more` : text;
}

export function fileNameFor(name) {
  const slug = String(name).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "graph"}.svg`;
}
