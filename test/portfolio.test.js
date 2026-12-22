import { describe, expect, it } from "vitest";
import { fallbackProjects, filterProjects, loadPortfolio, normalizePortfolio, PORTFOLIO_URL } from "../src/portfolio.js";

describe("normalizePortfolio", () => {
  it("keeps valid GitHub projects and tidies their fields", () => {
    const out = normalizePortfolio([
      { name: "a", url: "https://github.com/Arax7X/a", category: "Interfaces", stack: ["React", "Vite", "SVG", "Extra"], release: "v1.0.0" },
      { name: "b", url: "https://evil.example/b" },
      { name: "c", url: "https://github.com/Arax7X/c", category: "Unknown", stack: "Rust" },
      null,
    ]);
    expect(out).toEqual([
      { name: "a", url: "https://github.com/Arax7X/a", category: "Interfaces", stack: ["React", "Vite", "SVG"], release: "v1.0.0" },
      { name: "c", url: "https://github.com/Arax7X/c", category: "Developer infrastructure", stack: ["Rust"], release: undefined },
    ]);
  });
  it("returns nothing for non-lists", () => {
    expect(normalizePortfolio({})).toEqual([]);
  });
});

describe("filterProjects", () => {
  it("filters by category", () => {
    expect(filterProjects(fallbackProjects, "All")).toHaveLength(fallbackProjects.length);
    expect(filterProjects(fallbackProjects, "Interfaces").map((p) => p.name)).toEqual(["atlasgraph"]);
  });
});

describe("loadPortfolio", () => {
  it("uses the live list when it loads", async () => {
    let asked;
    const fetchImpl = async (url) => {
      asked = url;
      return { ok: true, json: async () => [{ name: "live", url: "https://github.com/Arax7X/live" }] };
    };
    const result = await loadPortfolio(fetchImpl);
    expect(asked).toBe(PORTFOLIO_URL);
    expect(result.live).toBe(true);
    expect(result.projects[0].name).toBe("live");
  });
  it("falls back when offline or the response is bad", async () => {
    expect(await loadPortfolio(async () => { throw new Error("offline"); })).toEqual({ projects: fallbackProjects, live: false });
    expect(await loadPortfolio(async () => ({ ok: false, status: 500 }))).toEqual({ projects: fallbackProjects, live: false });
    expect((await loadPortfolio(async () => ({ ok: true, json: async () => [] }))).live).toBe(false);
  });
});
