import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../src/App.jsx";
import { fallbackProjects, sampleGraph } from "./fixtures.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const offline = async () => ({ projects: fallbackProjects, live: false });
const setup = (props = {}) => {
  const user = userEvent.setup();
  const utils = render(<App portfolioLoader={offline} {...props} />);
  return { user, ...utils };
};
const graph = () => screen.getByRole("group", { name: /architecture graph/ });
const details = () => screen.getByRole("region", { name: "Module details" });

describe("App", () => {
  it("draws every module and relation of the sample graph", () => {
    setup();
    for (const m of sampleGraph.modules) expect(within(graph()).getByRole("button", { name: new RegExp(m.label) })).toBeTruthy();
    expect(screen.getAllByTestId("edge")).toHaveLength(sampleGraph.relations.length);
  });

  it("shows the selected module's connections and follows them", async () => {
    const { user } = setup();
    await user.click(within(graph()).getByRole("button", { name: /^Orders/ }));
    expect(within(details()).getByRole("heading", { level: 2 }).textContent).toBe("Orders");
    expect(within(details()).getByText("Outgoing").nextSibling.textContent).toBe("2");
    await user.click(within(details()).getByRole("button", { name: /Mailhook/ }));
    expect(within(details()).getByRole("heading", { level: 2 }).textContent).toBe("Mailhook");
  });

  it("selects a module with the keyboard", async () => {
    const { user } = setup();
    within(graph()).getByRole("button", { name: /^Redis/ }).focus();
    await user.keyboard("{Enter}");
    expect(within(details()).getByRole("heading", { level: 2 }).textContent).toBe("Redis");
  });

  it("closes the details panel and reopens it on the next selection", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("region", { name: "Module details" })).toBeNull();
    await user.click(within(graph()).getByRole("button", { name: /^Catalog/ }));
    expect(within(details()).getByRole("heading", { level: 2 }).textContent).toBe("Catalog");
  });

  it("filters relations by type", async () => {
    const { user } = setup();
    await user.selectOptions(screen.getByLabelText("Relations"), "event");
    expect(screen.getAllByTestId("edge")).toHaveLength(1);
    await user.selectOptions(screen.getByLabelText("Relations"), "data");
    expect(screen.getAllByTestId("edge")).toHaveLength(4);
  });

  it("zooms in and out within limits", async () => {
    const { user } = setup();
    const zoomIn = screen.getByRole("button", { name: "Zoom in" });
    for (let i = 0; i < 6; i++) await user.click(zoomIn);
    expect(screen.getByText("200%")).toBeTruthy();
    expect(zoomIn.disabled).toBe(true);
    expect(graph().getAttribute("viewBox")).toBe("180 130 360 260");
    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(screen.getByText("175%")).toBeTruthy();
  });

  it("exports the visible graph as an SVG file", async () => {
    const created = [];
    URL.createObjectURL = vi.fn((blob) => { created.push(blob); return "blob:x"; });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () { this.dataset.clicked = this.download; });
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Export SVG" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(created[0].type).toBe("image/svg+xml");
    const text = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsText(created[0]); });
    expect(text).toContain("Postgres");
    expect(click.mock.contexts[0].download).toBe("atlas-commerce.svg");
    click.mockRestore();
  });

  it("imports a graph from a JSON file", async () => {
    const { user } = setup();
    const file = new File([JSON.stringify({
      name: "Blog",
      modules: [{ id: "web", label: "Web app", kind: "boundary", x: 40, y: 40 }, { id: "db", label: "SQLite", kind: "store", x: 320, y: 40 }],
      relations: [["web", "db", "reads", "data"]],
    })], "blog.json", { type: "application/json" });
    await user.upload(screen.getByTestId("file-input"), file);
    expect(await screen.findByText(/Loaded Blog: 2 modules, 1 relations/)).toBeTruthy();
    expect(within(graph()).getByRole("button", { name: /SQLite/ })).toBeTruthy();
    expect(screen.getByText("Architecture / Blog")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Load sample" }));
    expect(within(graph()).getByRole("button", { name: /Postgres/ })).toBeTruthy();
  });

  it("names the modules in a circular dependency", async () => {
    const { user } = setup();
    const graphFile = { modules: [{ id: "a", label: "Orders" }, { id: "b", label: "Payments" }], relations: [["a", "b"], ["b", "a"]] };
    await user.upload(screen.getByTestId("file-input"), new File([JSON.stringify(graphFile)], "c.json", { type: "application/json" }));
    expect(await screen.findByText(/Circular dependencies found: 1 \(Orders → Payments → Orders\)\./)).toBeTruthy();
  });

  it("explains why a bad file can't be imported", async () => {
    const { user } = setup();
    const file = new File([JSON.stringify({ modules: [{ id: "a", y: 5 }] })], "bad.json", { type: "application/json" });
    await user.upload(screen.getByTestId("file-input"), file);
    expect(await screen.findByText(/Couldn't load bad.json: Module 1 needs numeric "x" and "y"/)).toBeTruthy();
    expect(within(graph()).getByRole("button", { name: /Postgres/ })).toBeTruthy();
  });

  it("lists modules in a table and opens one on the graph", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Modules" }));
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(sampleGraph.modules.length + 1);
    await user.click(screen.getByRole("button", { name: "Postgres" }));
    expect(within(details()).getByRole("heading", { level: 2 }).textContent).toBe("Postgres");
  });

  it("shows the portfolio and filters it by category", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Portfolio" }));
    expect(screen.getAllByRole("link")).toHaveLength(fallbackProjects.length);
    expect(screen.getByText("Showing the offline project list.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Defensive security" }));
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual([expect.stringContaining("sentinel-kit")]);
  });

  it("uses the live portfolio when it loads", async () => {
    const live = async () => ({ projects: [{ name: "live-one", category: "Interfaces", stack: ["X"], url: "https://github.com/Arax7X/live-one" }], live: true });
    const { user } = setup({ portfolioLoader: live });
    await user.click(screen.getByRole("button", { name: "Portfolio" }));
    expect(await screen.findByText("live-one")).toBeTruthy();
    expect(screen.queryByText("Showing the offline project list.")).toBeNull();
  });
});

describe("moving around", () => {
  it("moves a zoomed view with the arrow keys and centres it again when zoomed out", async () => {
    const { user } = setup();
    const zoomIn = screen.getByRole("button", { name: "Zoom in" });
    for (let i = 0; i < 4; i++) await user.click(zoomIn);
    expect(graph().getAttribute("viewBox")).toBe("180 130 360 260");
    // A module already in view: focusing one outside it moves the view there.
    within(graph()).getByRole("button", { name: /^Catalog/ }).focus();
    await user.keyboard("{ArrowRight}{ArrowDown}");
    expect(graph().getAttribute("viewBox")).toBe("240 190 360 260");
    const zoomOut = screen.getByRole("button", { name: "Zoom out" });
    for (let i = 0; i < 4; i++) await user.click(zoomOut);
    expect(graph().getAttribute("viewBox")).toBe("0 0 720 520");
  });
});

describe("narrow screens", () => {
  it("drops the fixed width and stacks the page", () => {
    // jsdom does no layout, so this checks that the rules are still there.
    const css = readFileSync("src/styles.css", "utf8");
    const narrow = css.slice(css.indexOf("@media (max-width: 900px)"));
    expect(narrow).toContain("body { min-width: 0; }");
    expect(narrow).toContain("main { grid-template-columns: minmax(0, 1fr);");
  });
});

describe("what depends on a module", () => {
  it("counts and names indirect dependents", async () => {
    const { user } = setup();
    await user.click(within(graph()).getByRole("button", { name: /^Redis/ }));
    expect(within(details()).getByText("Depend on it").nextSibling.textContent).toBe("2");
    await user.click(within(details()).getByRole("button", { name: "API Gateway" }));
    expect(within(details()).getByRole("heading", { level: 2 }).textContent).toBe("API Gateway");
    expect(within(details()).getByText("Depend on it").nextSibling.textContent).toBe("0");
  });
});

describe("selecting an unconnected module", () => {
  it("does not dim the selected module itself", () => {
    setup({ initialGraph: { name: "G", relations: [], modules: [{ id: "a", label: "Alone", kind: "service", x: 0, y: 0, detail: "" }] } });
    expect(within(graph()).getByRole("button", { name: /^Alone/ }).getAttribute("class")).not.toContain("dimmed");
  });
});

describe("reloading", () => {
  const file = () => new File([JSON.stringify({ name: "Mine", modules: [{ id: "a", label: "Only one" }] })], "g.json", { type: "application/json" });

  it("brings back a large graph whose modules were placed automatically", async () => {
    // Fifty in a chain are laid out past the largest position a file may give.
    const modules = Array.from({ length: 50 }, (_, i) => ({ id: `m${i}` }));
    const relations = modules.slice(1).map((m, i) => [`m${i}`, m.id]);
    const chain = new File([JSON.stringify({ name: "Chain", modules, relations })], "chain.json", { type: "application/json" });
    const { user, unmount } = setup();
    await user.upload(screen.getByTestId("file-input"), chain);
    await screen.findByText("Architecture / Chain");
    unmount();
    setup();
    expect(screen.getByText("Architecture / Chain")).toBeTruthy();
  });

  it("brings back the imported graph until the sample is loaded", async () => {
    const { user, unmount } = setup();
    await user.upload(screen.getByTestId("file-input"), file());
    await screen.findByText("Architecture / Mine");
    unmount();
    const again = setup();
    expect(screen.getByText("Architecture / Mine")).toBeTruthy();
    await again.user.click(screen.getByRole("button", { name: "Load sample" }));
    again.unmount();
    setup();
    expect(screen.getByText("Architecture / Atlas Commerce")).toBeTruthy();
  });

  it("ignores a saved graph it cannot read", () => {
    window.localStorage.setItem("atlasgraph:graph", "{broken");
    setup();
    expect(screen.getByText("Architecture / Atlas Commerce")).toBeTruthy();
  });
});

describe("keyboard in a zoomed graph", () => {
  it("brings the focused module into view", async () => {
    const modules = [
      { id: "a", label: "Left", kind: "service", x: 0, y: 220, detail: "" },
      { id: "b", label: "Right", kind: "service", x: 1800, y: 220, detail: "" },
    ];
    const { user } = setup({ initialGraph: { name: "Wide", modules, relations: [] } });
    for (let i = 0; i < 4; i++) await user.click(screen.getByRole("button", { name: "Zoom in" }));
    const right = within(graph()).getByRole("button", { name: /^Right/ });
    act(() => right.focus());
    const [x, , w] = graph().getAttribute("viewBox").split(" ").map(Number);
    expect(x <= 1800 && x + w >= 1960).toBe(true);
  });
});
