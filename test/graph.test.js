import blog from "../examples/blog.json";
import { findOrphans } from "../src/graph.js";
import { describeCycles, findCycles, toMermaid } from "../src/graph.js";
import { describe, expect, it } from "vitest";
import {
  CANVAS,
  NODE_HEIGHT,
  NODE_WIDTH,
  canvasFor,
  fitText,
  clampPan,
  clampZoom,
  zoomMax,
  panTo,
  zoomStep,
  connectionsOf,
  edgeGeometry,
  fileNameFor,
  parseGraph,
  relationsFor,
  sampleGraph,
  toStandaloneSvg,
  viewBoxFor,
  dependentsOf,
} from "../src/graph.js";

describe("relationsFor", () => {
  it("returns every relation for 'all'", () => {
    expect(relationsFor(sampleGraph, "all")).toHaveLength(8);
  });
  it("filters by relation type", () => {
    expect(relationsFor(sampleGraph, "request").map((r) => r.label)).toEqual(["authenticate", "queries", "commands"]);
    expect(relationsFor(sampleGraph, "event")).toEqual([{ from: "orders", to: "mail", label: "publishes", type: "event" }]);
    expect(relationsFor(sampleGraph, "data")).toHaveLength(4);
  });
});

describe("connectionsOf", () => {
  it("splits relations into incoming and outgoing", () => {
    const { incoming, outgoing } = connectionsOf(sampleGraph, "orders");
    expect(incoming.map((r) => r.other.id)).toEqual(["gateway"]);
    expect(outgoing.map((r) => r.other.id)).toEqual(["database", "mail"]);
  });
  it("counts every relation into the database", () => {
    expect(connectionsOf(sampleGraph, "database").incoming).toHaveLength(3);
  });
});

describe("edgeGeometry", () => {
  const a = { x: 0, y: 0 };
  it("connects facing sides when the target is to the right", () => {
    const g = edgeGeometry(a, { x: 300, y: 0 });
    expect(g.start).toEqual({ x: NODE_WIDTH, y: NODE_HEIGHT / 2 });
    expect(g.end.x).toBeLessThan(300);
    expect(g.d.startsWith(`M ${NODE_WIDTH} ${NODE_HEIGHT / 2}`)).toBe(true);
  });
  it("connects facing sides when the target is to the left", () => {
    const g = edgeGeometry({ x: 300, y: 0 }, a);
    expect(g.start.x).toBe(300);
    expect(g.end.x).toBeGreaterThan(NODE_WIDTH);
  });
  it("goes vertically when the target is below", () => {
    const g = edgeGeometry(a, { x: 0, y: 300 });
    expect(g.start).toEqual({ x: NODE_WIDTH / 2, y: NODE_HEIGHT });
    expect(g.end.y).toBeLessThan(300);
  });
});

describe("zoom", () => {
  it("clamps between 50% and 200%", () => {
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(5)).toBe(2);
    expect(clampZoom(1.25)).toBe(1.25);
  });
  it("keeps the centre fixed", () => {
    expect(viewBoxFor(1)).toBe(`0 0 ${CANVAS.width} ${CANVAS.height}`);
    expect(viewBoxFor(2)).toBe("180 130 360 260");
    expect(viewBoxFor(0.5)).toBe("-360 -260 1440 1040");
  });
});

describe("canvasFor", () => {
  it("never shrinks below the default canvas", () => {
    expect(canvasFor(sampleGraph)).toEqual(CANVAS);
  });
  it("grows to fit far-away modules", () => {
    const g = { modules: [{ x: 1000, y: 900 }] };
    expect(canvasFor(g)).toEqual({ width: 1000 + NODE_WIDTH + 40, height: 900 + NODE_HEIGHT + 40 });
  });
});

describe("parseGraph", () => {
  const valid = {
    name: "Shop",
    modules: [
      { id: "web", label: "Web", kind: "boundary", x: 0, y: 0 },
      { id: "db", kind: "store", x: 300, y: 0 },
    ],
    relations: [["web", "db", "reads", "data"]],
  };

  it("accepts a valid graph and fills defaults", () => {
    const g = parseGraph(JSON.stringify(valid));
    expect(g.name).toBe("Shop");
    expect(g.modules[1]).toEqual({ id: "db", label: "db", kind: "store", x: 300, y: 0, detail: "" });
    expect(g.relations).toEqual([{ from: "web", to: "db", label: "reads", type: "data" }]);
  });

  it("accepts relations written as objects and defaults the type", () => {
    const g = parseGraph({ ...valid, relations: [{ from: "web", to: "db" }] });
    expect(g.relations[0]).toEqual({ from: "web", to: "db", label: "", type: "request" });
  });

  it.each([
    ["not json", "{", /valid JSON/],
    ["no modules", { modules: [] }, /non-empty/],
    ["duplicate ids", { modules: [{ id: "a", x: 0, y: 0 }, { id: "a", x: 1, y: 1 }] }, /used twice/],
    ["bad kind", { modules: [{ id: "a", kind: "lambda", x: 0, y: 0 }] }, /kind "lambda"/],
    ["half a position", { modules: [{ id: "a", x: 1 }] }, /numeric "x" and "y"/],
    ["unknown target", { ...valid, relations: [["web", "nope"]] }, /unknown module "nope"/],
    ["self loop", { ...valid, relations: [["web", "web"]] }, /to itself/],
    ["bad relation type", { ...valid, relations: [["web", "db", "x", "rpc"]] }, /type "rpc"/],
  ])("rejects %s", (_, input, message) => {
    expect(() => parseGraph(typeof input === "string" ? input : JSON.stringify(input))).toThrow(message);
  });
});

describe("automatic positions", () => {
  const at = (graph) => Object.fromEntries(graph.modules.map((m) => [m.id, [m.x, m.y]]));
  const modules = (...ids) => ids.map((id) => ({ id }));

  it("puts each module to the right of what points at it, without overlaps", () => {
    const g = parseGraph({ modules: modules("db", "api", "web", "jobs"), relations: [["web", "api"], ["api", "db"], ["web", "jobs"], ["web", "db"]] });
    const p = at(g);
    expect([p.web[0], p.api[0], p.jobs[0], p.db[0]]).toEqual([40, 280, 280, 520]);
    expect(Math.abs(p.api[1] - p.jobs[1])).toBeGreaterThanOrEqual(NODE_HEIGHT);
  });

  it("copes with circles", () => {
    const g = parseGraph({ modules: modules("a", "b", "c"), relations: [["a", "b"], ["b", "c"], ["c", "a"]] });
    expect(g.modules.map((m) => m.x)).toEqual([40, 280, 520]);
  });

  it("keeps given positions and puts the others below them", () => {
    const g = parseGraph({ modules: [{ id: "a", x: 500, y: 300 }, { id: "b" }], relations: [["a", "b"]] });
    expect(at(g).a).toEqual([500, 300]);
    expect(at(g).b[1]).toBeGreaterThan(300 + NODE_HEIGHT);
  });
});

describe("toStandaloneSvg", () => {
  it("draws every module and the chosen relations", () => {
    const svg = toStandaloneSvg(sampleGraph, relationsFor(sampleGraph, "event"));
    expect(svg.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\"")).toBe(true);
    expect(svg.match(/<rect x=/g)).toHaveLength(sampleGraph.modules.length);
    expect(svg.match(/marker-end/g)).toHaveLength(1);
    expect(svg).toContain(">publishes<");
  });
  it("escapes text so labels can't inject markup", () => {
    const g = parseGraph({ name: "<x>", modules: [{ id: "a", label: "<script>alert(1)</script>", x: 0, y: 0 }] });
    const svg = toStandaloneSvg(g);
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
  });
  it("is well-formed XML", () => {
    const doc = new DOMParser().parseFromString(toStandaloneSvg(sampleGraph), "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
  });
});

describe("fileNameFor", () => {
  it("makes a safe file name", () => {
    expect(fileNameFor("Atlas Commerce")).toBe("atlas-commerce.svg");
    expect(fileNameFor("!!!")).toBe("graph.svg");
  });
});

describe("examples", () => {
  it("examples/blog.json is a valid graph", async () => {
    const { readFileSync } = await import("node:fs");
    const g = parseGraph(readFileSync("examples/blog.json", "utf8"));
    expect(g.modules).toHaveLength(5);
    expect(g.relations).toHaveLength(5);
  });
});

describe("parseGraph with bad input", () => {
  const node = { id: "a", x: 0, y: 0 };
  it("explains what is wrong instead of breaking the canvas", () => {
    expect(() => parseGraph({ modules: [node], relations: {} })).toThrow('"relations" must be a list');
    expect(() => parseGraph({ modules: [{ ...node, x: -500 }] })).toThrow("between 0 and 10000");
    const two = [node, { id: "b", x: 300, y: 0 }];
    expect(() => parseGraph({ modules: two, relations: [["a", "b", "", "toString"]] })).toThrow("has type");
  });
});

it("writes no control characters into the SVG", () => {
  const svg = toStandaloneSvg(parseGraph({ modules: [{ id: "a", label: "x\u0001y", x: 0, y: 0 }] }));
  expect(svg).toContain(">xy<");
});

it("turns accented names into plain file names", () => {
  expect(fileNameFor("Café Señal")).toBe("cafe-senal.svg");
});

describe("toMermaid", () => {
  it("writes nodes and labelled arrows", () => {
    const text = toMermaid({ modules: [{ id: "a", label: 'A "x"' }, { id: "b", label: "B" }], relations: [{ from: "a", to: "b", label: "calls" }] });
    expect(text).toBe('flowchart LR\n  m0["A  x"]\n  m1["B"]\n  m0 -->|"calls"| m1\n');
  });
});

describe("findCycles", () => {
  it("finds a circle and accepts a chain", () => {
    const modules = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const chain = [{ from: "a", to: "b" }, { from: "b", to: "c" }];
    expect(findCycles({ modules, relations: chain })).toEqual([]);
    expect(findCycles({ modules, relations: [...chain, { from: "c", to: "a" }] })).toEqual([["a", "b", "c"]]);
  });
});

describe("findOrphans", () => {
  it("lists modules with no relations", () => {
    const modules = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(findOrphans({ modules, relations: [{ from: "a", to: "b" }] })).toEqual(["c"]);
  });
});

import { edgesFor } from "../src/graph.js";

describe("relations between the same two modules", () => {
  const modules = [{ id: "a", x: 0, y: 0 }, { id: "b", x: 300, y: 0 }, { id: "c", x: 0, y: 300 }];
  const graph = { modules };

  it("do not draw on top of each other, in either direction", () => {
    for (const other of ["b", "c"]) {
      const edges = edgesFor(graph, [{ from: "a", to: other }, { from: other, to: "a" }]);
      const [first, second] = edges.map((e) => e.label);
      expect(Math.abs(first.y - second.y)).toBeGreaterThanOrEqual(16);
      expect(edges[0].d).not.toBe(edges[1].d);
    }
  });

  it("leave a single relation where it was", () => {
    expect(edgesFor(graph, [{ from: "a", to: "b" }])).toEqual([edgeGeometry(modules[0], modules[1])]);
  });
});

describe("circles closed by an event", () => {
  it("are not circular dependencies", () => {
    const graph = parseGraph({ modules: [{ id: "a" }, { id: "b" }], relations: [["a", "b"], ["b", "a", "done", "event"]] });
    expect(findCycles(graph)).toEqual([]);
  });
});

describe("circles with several relations", () => {
  it("counts a circle once when a module has two relations back", () => {
    const graph = parseGraph({
      modules: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 300, y: 0 }],
      relations: [["a", "b"], ["b", "a", "replies"], ["b", "a", "notifies", "event"]],
    });
    expect(findCycles(graph)).toEqual([["a", "b"]]);
  });
});

describe("moving a zoomed view", () => {
  it("stays inside the canvas and cannot move when everything fits", () => {
    expect(clampPan({ x: 999, y: -999 }, 2, CANVAS)).toEqual({ x: 180, y: -130 });
    expect(clampPan({ x: 50, y: 50 }, 1, CANVAS)).toEqual({ x: 0, y: 0 });
    expect(viewBoxFor(2, CANVAS, { x: 999, y: 999 })).toBe("360 260 360 260");
  });
});

describe("long names", () => {
  it("leaves the sample text whole and shortens what would leave the box", () => {
    for (const m of [...sampleGraph.modules, ...blog.modules]) {
      expect(fitText(m.label, 13)).toBe(m.label);
      expect(fitText(m.detail, 10)).toBe(m.detail);
    }
    expect(fitText("Customer Notification Dispatcher", 13)).toMatch(/^Customer.{3,12}…$/);
    expect(fitText("注".repeat(20), 13).length).toBeLessThanOrEqual(9);
  });

  it("keeps the full name as a tooltip in the exported SVG", () => {
    const graph = parseGraph({ modules: [{ id: "a", label: "Customer Notification Dispatcher", x: 0, y: 0 }] });
    const svg = toStandaloneSvg(graph);
    expect(svg).toContain("<title>Customer Notification Dispatcher</title>");
    expect(svg).toContain("…</text>");
  });
});

describe("describeCycles", () => {
  it("shows three circles and counts the rest", () => {
    const modules = ["a", "b"].map((id) => ({ id, label: id.toUpperCase() }));
    const text = describeCycles({ modules }, Array(5).fill(["a", "b"]));
    expect(text).toBe("A → B → A; A → B → A; A → B → A; and 2 more");
  });
});

describe("dependentsOf", () => {
  const graph = parseGraph({
    modules: ["web", "api", "db", "worker"].map((id) => ({ id })),
    relations: [["web", "api"], ["api", "db", "reads", "data"], ["db", "api", "notifies", "event"], ["worker", "web", "done", "event"]],
  });

  it("follows requests and data access back to everything that needs a module", () => {
    expect(dependentsOf(graph, "db")).toEqual(["api", "web"]);
  });
  it("leaves out events and copes with circles", () => {
    expect(dependentsOf(graph, "web")).toEqual([]);
    const circle = parseGraph({ modules: [{ id: "a" }, { id: "b" }], relations: [["a", "b"], ["b", "a"]] });
    expect(dependentsOf(circle, "a")).toEqual(["b"]);
  });
});

describe("zooming a large graph", () => {
  it("allows enough to read it, and comes back the same way", () => {
    expect(zoomMax(CANVAS)).toBe(2);
    const max = zoomMax({ width: 7200, height: 520 });
    expect(max).toBe(20);
    let zoom = 1;
    let clicks = 0;
    while (zoom < max) {
      zoom = zoomStep(zoom, 1, max);
      clicks += 1;
    }
    expect(clicks).toBeLessThan(12);
    while (zoom > 2) zoom = zoomStep(zoom, -1, max);
    expect(zoom).toBe(2);
    expect(zoomStep(2, -1, max)).toBe(1.75);
    expect(zoomStep(2, 1, 2)).toBe(2);
  });
});

describe("relation types in exports", () => {
  const graph = parseGraph({ modules: [{ id: "a" }, { id: "b" }], relations: [["a", "b", "", "request"], ["a", "b", "", "data"], ["a", "b", "", "event"]] });

  it("keeps the line styles in the SVG", () => {
    const paths = [...new DOMParser().parseFromString(toStandaloneSvg(graph), "image/svg+xml").querySelectorAll("path[marker-end]")];
    expect(paths.map((p) => [p.getAttribute("stroke"), p.getAttribute("stroke-dasharray")])).toEqual([["#6e7c92", null], ["#6e7c92", "5 4"], ["#b38a45", null]]);
  });

  it("dots data and event arrows in Mermaid", () => {
    expect(toMermaid(graph).split("\n").slice(3, 6)).toEqual(["  m0 --> m1", "  m0 -.-> m1", "  m0 -.-> m1"]);
  });
});

describe("panTo", () => {
  const canvas = { width: 2000, height: 520 };
  it("leaves the view alone when the module is in it", () => {
    const pan = { x: 10, y: 0 };
    expect(panTo({ x: 940, y: 220 }, 4, canvas, pan)).toBe(pan);
  });
  it("centres a module that is out of view, without leaving the canvas", () => {
    expect(panTo({ x: 1500, y: 220 }, 4, canvas)).toEqual({ x: 580, y: -6 });
    expect(panTo({ x: 0, y: 0 }, 4, canvas)).toEqual({ x: -750, y: -195 });
  });
});

describe("Mermaid export of blank names", () => {
  it("never writes empty quotes, which Mermaid refuses", () => {
    const text = toMermaid(parseGraph({ modules: [{ id: "api", label: "  " }, { id: "<>", label: "" }], relations: [["api", "<>", "|"]] }));
    expect(text).toBe('flowchart LR\n  m0["api"]\n  m1["m1"]\n  m0 --> m1\n');
  });
});
