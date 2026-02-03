# Neuro

A local-first thinking environment. Your second brain, rendered in space.

![Local-first](https://img.shields.io/badge/local--first-yes-6ee7b7)
![On-device AI](https://img.shields.io/badge/AI-on--device-818cf8)

## What is this?

Neuro is a spatial knowledge graph where thoughts become nodes and connections emerge naturally. It runs entirely in your browser with:

- **On-device embeddings** — Every thought is vectorized locally using `all-MiniLM-L6-v2`. No cloud, no API keys, no data leaving your machine.
- **Semantic discovery** — Related thoughts surface automatically based on meaning, not just explicit links.
- **Spatial memory** — Drag nodes anywhere. Your brain remembers where things are; so does Neuro.
- **Local persistence** — Your graph saves to localStorage. Export to JSON anytime.

## Quick Start

```bash
npm install
npm run dev
```

Open http://localhost:5173

## Features

### Core
- **Spatial canvas** — Pan, drag nodes, zoom with your mind (not literally, yet)
- **Node types** — Ideas (◆), Notes (■), Questions (▲), Insights (●)
- **Inline editing** — Click any node's title or body to edit
- **Command palette** — `⌘K` to create new thoughts

### Embeddings
- Model loads once (~20MB), cached by browser
- Every node gets a 384-dimensional vector
- "Semantic neighbors" appear in the detail panel — thoughts related by meaning, not explicit connection

### Import/Export
- **Markdown import** — Drag `.md` files onto the canvas. Title from `# heading`, body from content.
- **JSON export** — Download your full graph as `neuro-graph-YYYY-MM-DD.json`
- **JSON import** — Restore from backup or move between machines

## Architecture

```
neuro/
├── Neuro.jsx        # Main app, canvas, UI components
├── embeddings.js    # Transformers.js wrapper for on-device ML
├── main.jsx         # React entry point
└── index.html       # Vite entry
```

### Key dependencies
- **React** — UI
- **Transformers.js** — On-device inference via ONNX Runtime
- **Vite** — Dev server and build

## Philosophy

> "Your data should outlive the app."

Neuro follows the **file-over-app** philosophy. Your thoughts are stored as plain JSON. No proprietary formats, no vendor lock-in. Export anytime, import anywhere.

The neural metaphor is intentional: nodes are neurons, connections are synapses, and your attention is signal propagation. Thinking as a graph.

## Roadmap

- [ ] SQLite + markdown files for true file-based persistence
- [ ] Automerge CRDTs for peer-to-peer sync
- [ ] WebGPU 3D visualization
- [ ] Local LLM integration for thought expansion

## License

MIT
