// Project list for the Portfolio view. It loads the live list from the profile
// repository and falls back to the copy below when offline.

export const PORTFOLIO_URL = "https://raw.githubusercontent.com/Arax7X/Arax7X/main/portfolio.json";

export const CATEGORIES = ["All", "Developer infrastructure", "System tools", "Interfaces", "Defensive security"];

export const fallbackProjects = [
  { name: "atlas-cron", category: "Developer infrastructure", stack: ["Rust", "CLI"], url: "https://github.com/Arax7X/atlas-cron" },
  { name: "atlas-chart", category: "Developer infrastructure", stack: ["Rust", "SVG"], url: "https://github.com/Arax7X/atlas-chart" },
  { name: "dexter", category: "System tools", stack: ["JavaScript", "MV3"], url: "https://github.com/Arax7X/dexter" },
  { name: "atlas-tabs", category: "System tools", stack: ["JavaScript", "Chrome"], url: "https://github.com/Arax7X/atlas-tabs" },
  { name: "atlasgraph", category: "Interfaces", stack: ["React", "Vite"], url: "https://github.com/Arax7X/atlasgraph" },
  { name: "sentinel-kit", category: "Defensive security", stack: ["Rust", "Linux"], url: "https://github.com/Arax7X/sentinel-kit" },
];

// Keeps only well-formed entries pointing at github.com, featured projects first.
export function normalizePortfolio(data) {
  if (!Array.isArray(data)) return [];
  return data
    .filter((p) => p && typeof p.name === "string" && typeof p.url === "string" && /^https:\/\/github\.com\//.test(p.url))
    .map((p) => ({
      name: p.name,
      category: CATEGORIES.includes(p.category) ? p.category : "Developer infrastructure",
      stack: (Array.isArray(p.stack) ? p.stack : [p.stack]).filter(Boolean).slice(0, 3).map(String),
      release: typeof p.release === "string" ? p.release : undefined,
      url: p.url,
    }));
}

export function filterProjects(projects, category) {
  return category === "All" ? projects : projects.filter((p) => p.category === category);
}

export async function loadPortfolio(fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(PORTFOLIO_URL);
    if (!res.ok) throw new Error(String(res.status));
    const projects = normalizePortfolio(await res.json());
    return projects.length ? { projects, live: true } : { projects: fallbackProjects, live: false };
  } catch {
    return { projects: fallbackProjects, live: false };
  }
}
