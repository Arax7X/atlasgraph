# AtlasGraph

Interactive architecture map for exploring how the parts of a system connect. Click a module to see what calls it and what it calls, filter by relation type, load your own graph from a JSON file and export the result as an SVG.

**[Open the live demo](https://arax7x.github.io/atlasgraph/)**

## Features

- **Graph canvas:** modules are drawn as boundaries, services, stores or external systems. Lines are styled by type: solid for requests, dashed for data access, amber for events.
- **Details panel:** shows incoming and outgoing connections for the selected module. Click one to jump to it.
- **What breaks if it fails:** the details panel counts every module that depends on the selected one, directly or through others, and names the indirect ones. Requests and data access count; events do not, because a publisher does not wait for who listens.
- **Relation filter:** show all relations, or only requests, data access or events.
- **Zoom** from 50% to 200%, and further for large graphs. When zoomed in, drag the canvas to move around, or use the arrow keys after selecting a module; tabbing to a module outside the view brings it into sight.
- **Export SVG:** saves a standalone SVG of what you're looking at, with no external CSS.
- **Import JSON:** load your own graph. Mistakes come with a clear message, such as "Relation 2 ends at unknown module "db"".
- **Stays put:** an imported graph is kept in your browser and comes back after a reload, until you press **Load sample**.
- **Modules view:** a table of every module with its connection counts.
- **Keyboard:** Tab to a module, then press Enter to select it.

## Graph file format

```json
{
  "name": "Blog platform",
  "modules": [
    { "id": "web", "label": "Web app", "kind": "service", "x": 280, "y": 120, "detail": "Server-rendered pages" },
    { "id": "db", "label": "SQLite", "kind": "store", "x": 520, "y": 210 }
  ],
  "relations": [
    ["web", "db", "reads", "data"],
    { "from": "web", "to": "db", "label": "writes", "type": "data" }
  ]
}
```

- `kind`: `boundary`, `service` (default), `store` or `external`
- relation `type`: `request` (default), `data` or `event`
- `x` and `y` are optional. Leave both out and the module is placed for you, to the right of what points at it.
- `x` and `y` are the top-left corner of the module. Each module is 160 × 68 and the canvas grows to fit.

There's a full example in [`examples/blog.json`](examples/blog.json).

## Development

```bash
npm install
npm run dev     # local server
npm test
npm run build
```

The graph logic lives in `src/graph.js` and has no React dependency, so you can reuse it elsewhere. Every push to `main` runs the tests and deploys the demo to GitHub Pages.

## License

MIT

## Mermaid and circles

**Export Mermaid** saves the graph as text that GitHub can draw, with data access and events as dotted arrows. Importing a graph also says how many circular dependencies were found and names the modules in the first three. Events do not close a circle.

After an import, the message also counts modules that have no relations.
