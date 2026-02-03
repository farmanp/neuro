import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import * as THREE from "three";
import { loadModel, embed, findSimilar, isModelReady } from "./embeddings.js";

// ─────────────────────────────────────────────
// NEURO — A Local-First Thinking Environment
// "Your second brain, rendered in space."
// ─────────────────────────────────────────────

const COLORS = {
  void: "#08080c",
  surface: "#0e0e14",
  surfaceHover: "#16161f",
  border: "#1e1e2a",
  dim: "#4a4a5e",
  muted: "#7a7a94",
  text: "#c8c8d8",
  bright: "#eeeef4",
  accent: "#6ee7b7",
  accentDim: "#34d399",
  accentGlow: "rgba(110, 231, 183, 0.15)",
  link: "#818cf8",
  linkGlow: "rgba(129, 140, 248, 0.12)",
  warm: "#fbbf24",
  warmGlow: "rgba(251, 191, 36, 0.1)",
  rose: "#fb7185",
  roseGlow: "rgba(251, 113, 133, 0.1)",
};

const NODE_TYPES = {
  idea: { color: COLORS.accent, icon: "◆", label: "Idea" },
  note: { color: COLORS.link, icon: "■", label: "Note" },
  question: { color: COLORS.warm, icon: "▲", label: "Question" },
  insight: { color: COLORS.rose, icon: "●", label: "Insight" },
};

// ── Seed data representing a thinking session ──
const SEED_NODES = [
  { id: "1", type: "idea", title: "Local-first software", body: "Software that works primarily on the user's device, with optional sync. Ownership of data is a fundamental right.", x: 0, y: 0, connections: ["2", "3", "5"], created: Date.now() - 86400000 * 5, embedding: null },
  { id: "2", type: "note", title: "CRDTs for collaboration", body: "Conflict-free Replicated Data Types allow multiple users to edit simultaneously without a central server. Automerge and Yjs are leading implementations.", x: 280, y: -120, connections: ["1", "4"], created: Date.now() - 86400000 * 4, embedding: null },
  { id: "3", type: "question", title: "How do we make AI local?", body: "Running inference on-device is getting feasible with quantized models. But how do we handle the reasoning quality gap vs cloud models?", x: -250, y: -180, connections: ["1", "6"], created: Date.now() - 86400000 * 3, embedding: null },
  { id: "4", type: "insight", title: "Merkle-DAGs as knowledge graphs", body: "Content-addressed data structures could make knowledge graphs verifiable and portable. Every thought gets a hash.", x: 400, y: 80, connections: ["2", "7"], created: Date.now() - 86400000 * 2, embedding: null },
  { id: "5", type: "note", title: "The file-over-app philosophy", body: "Your data should outlive the app. Plain files, open formats. The Unix philosophy applied to personal knowledge.", x: -180, y: 140, connections: ["1", "8"], created: Date.now() - 86400000 * 1, embedding: null },
  { id: "6", type: "idea", title: "Embeddings as thought-space", body: "What if every note you write gets embedded into a vector space, so 'nearby' thoughts surface naturally? Semantic proximity as UI.", x: -450, y: -40, connections: ["3", "9"], created: Date.now() - 86400000 * 1, embedding: null },
  { id: "7", type: "question", title: "Can graphs replace folders?", body: "Hierarchies are limiting. Graphs let a single node exist in multiple contexts. But how do we prevent overwhelm?", x: 320, y: 250, connections: ["4", "5"], created: Date.now() - 3600000 * 12, embedding: null },
  { id: "8", type: "insight", title: "Thinking is spatial", body: "We remember where things are on a page, on a desk, in a room. Digital tools ignore this. What if your notes had persistent spatial positions?", x: -60, y: 320, connections: ["5", "9"], created: Date.now() - 3600000 * 6, embedding: null },
  { id: "9", type: "idea", title: "The Neuro concept", body: "A tool that models thinking as a neural network. Not a notebook — a second brain. Nodes fire and patterns emerge.", x: -380, y: 200, connections: ["6", "8"], created: Date.now() - 3600000 * 2, embedding: null },
];

// ── Utility: relative time ──
function timeAgo(ts) {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

// ── useEmbeddings hook — manages on-device semantic model ──
function useEmbeddings(nodes, setNodes) {
  const [modelReady, setModelReady] = useState(false);
  const [modelLoading, setModelLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const embeddingQueue = useRef([]);
  const isProcessing = useRef(false);

  // Load model on mount
  useEffect(() => {
    setModelLoading(true);
    loadModel((progress) => {
      if (progress.status === "progress") {
        setLoadProgress(Math.round(progress.progress || 0));
      }
    })
      .then(() => {
        setModelReady(true);
        setModelLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load embedding model:", err);
        setModelLoading(false);
      });
  }, []);

  // Process embedding queue
  const processQueue = useCallback(async () => {
    if (isProcessing.current || embeddingQueue.current.length === 0) return;
    isProcessing.current = true;

    while (embeddingQueue.current.length > 0) {
      const nodeId = embeddingQueue.current.shift();
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) continue;

      const text = `${node.title} ${node.body}`.trim();
      if (!text) continue;

      try {
        const embedding = await embed(text);
        if (embedding) {
          setNodes((prev) =>
            prev.map((n) => (n.id === nodeId ? { ...n, embedding } : n))
          );
        }
      } catch (err) {
        console.error(`Failed to embed node ${nodeId}:`, err);
      }
    }

    isProcessing.current = false;
  }, [nodes, setNodes]);

  // Queue a node for embedding
  const embedNode = useCallback(
    (nodeId) => {
      if (!modelReady) return;
      if (!embeddingQueue.current.includes(nodeId)) {
        embeddingQueue.current.push(nodeId);
      }
      // Use requestIdleCallback to avoid blocking UI
      if (typeof requestIdleCallback !== "undefined") {
        requestIdleCallback(() => processQueue());
      } else {
        setTimeout(() => processQueue(), 0);
      }
    },
    [modelReady, processQueue]
  );

  // Embed all nodes that don't have embeddings yet
  const embedAllNodes = useCallback(() => {
    if (!modelReady) return;
    nodes.forEach((node) => {
      if (!node.embedding) {
        embedNode(node.id);
      }
    });
  }, [modelReady, nodes, embedNode]);

  // Get similar nodes for a given node
  const getSimilarNodes = useCallback(
    (nodeId, topK = 5) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node || !node.embedding) return [];
      return findSimilar(node.embedding, nodes, nodeId, topK);
    },
    [nodes]
  );

  return {
    modelReady,
    modelLoading,
    loadProgress,
    embedNode,
    embedAllNodes,
    getSimilarNodes,
  };
}

// ── Graph Canvas (Three.js-inspired but 2D Canvas for reliability) ──
function GraphCanvas({ nodes, selectedId, onSelectNode, onMoveNode, pan, setPan }) {
  const canvasRef = useRef(null);
  const animRef = useRef(null);
  const dragRef = useRef(null);
  const panDragRef = useRef(null);
  const hoverRef = useRef(null);
  const timeRef = useRef(0);
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 600 });

  useEffect(() => {
    const resize = () => {
      const el = canvasRef.current?.parentElement;
      if (el) setCanvasSize({ w: el.clientWidth, h: el.clientHeight });
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const { w, h } = canvasSize;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    timeRef.current += 0.016;
    const t = timeRef.current;

    // Clear
    ctx.fillStyle = COLORS.void;
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.save();
    ctx.translate(w / 2 + pan.x, h / 2 + pan.y);
    const gridSize = 60;
    const gridAlpha = 0.04;
    ctx.strokeStyle = `rgba(255,255,255,${gridAlpha})`;
    ctx.lineWidth = 0.5;
    const startX = -Math.ceil((w / 2 + pan.x) / gridSize) * gridSize;
    const startY = -Math.ceil((h / 2 + pan.y) / gridSize) * gridSize;
    for (let x = startX; x < w - pan.x; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, -h);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = startY; y < h - pan.y; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(-w, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Draw connections
    nodes.forEach((node) => {
      node.connections.forEach((targetId) => {
        const target = nodes.find((n) => n.id === targetId);
        if (!target) return;
        const isActive = selectedId === node.id || selectedId === target.id;
        const alpha = isActive ? 0.4 : 0.1;
        const width = isActive ? 1.5 : 0.8;

        ctx.beginPath();
        ctx.moveTo(node.x, node.y);
        ctx.lineTo(target.x, target.y);
        ctx.strokeStyle = isActive
          ? NODE_TYPES[node.type]?.color || COLORS.accent
          : `rgba(255,255,255,${alpha})`;
        ctx.lineWidth = width;
        ctx.stroke();

        // Animated pulse along active edges
        if (isActive) {
          const pulse = ((t * 0.5) % 1);
          const px = node.x + (target.x - node.x) * pulse;
          const py = node.y + (target.y - node.y) * pulse;
          ctx.beginPath();
          ctx.arc(px, py, 2, 0, Math.PI * 2);
          ctx.fillStyle = NODE_TYPES[node.type]?.color || COLORS.accent;
          ctx.fill();
        }
      });
    });

    // Draw nodes
    nodes.forEach((node) => {
      const type = NODE_TYPES[node.type] || NODE_TYPES.idea;
      const isSelected = selectedId === node.id;
      const isHovered = hoverRef.current === node.id;
      const isConnected =
        selectedId &&
        nodes
          .find((n) => n.id === selectedId)
          ?.connections.includes(node.id);
      const radius = isSelected ? 28 : isHovered ? 24 : 20;
      const breathe = Math.sin(t * 2 + parseInt(node.id) * 1.5) * 2;

      // Glow
      if (isSelected || isHovered) {
        const gradient = ctx.createRadialGradient(
          node.x, node.y, radius * 0.5,
          node.x, node.y, radius * 3
        );
        gradient.addColorStop(0, type.color + "30");
        gradient.addColorStop(1, "transparent");
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius * 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Node circle
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + breathe, 0, Math.PI * 2);
      ctx.fillStyle = isSelected
        ? type.color + "25"
        : isConnected
        ? type.color + "15"
        : COLORS.surface;
      ctx.fill();
      ctx.strokeStyle = isSelected
        ? type.color
        : isConnected
        ? type.color + "60"
        : COLORS.border;
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.stroke();

      // Icon
      ctx.fillStyle = isSelected ? type.color : isConnected ? type.color + "cc" : COLORS.muted;
      ctx.font = `${isSelected ? 14 : 11}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(type.icon, node.x, node.y);

      // Label
      ctx.fillStyle = isSelected
        ? COLORS.bright
        : isHovered
        ? COLORS.text
        : COLORS.dim;
      ctx.font = `${isSelected ? "600" : "400"} ${isSelected ? 13 : 11}px "DM Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(node.title, node.x, node.y + radius + breathe + 16);
    });

    ctx.restore();
    animRef.current = requestAnimationFrame(draw);
  }, [nodes, selectedId, canvasSize, pan]);

  useEffect(() => {
    animRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animRef.current);
  }, [draw]);

  const getNodeAt = useCallback(
    (cx, cy) => {
      const { w, h } = canvasSize;
      const mx = cx - w / 2 - pan.x;
      const my = cy - h / 2 - pan.y;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        const dist = Math.sqrt((mx - n.x) ** 2 + (my - n.y) ** 2);
        if (dist < 30) return n;
      }
      return null;
    },
    [nodes, canvasSize, pan]
  );

  const handleMouseDown = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const node = getNodeAt(cx, cy);
    if (node) {
      onSelectNode(node.id);
      dragRef.current = { id: node.id, startX: node.x, startY: node.y, mouseX: e.clientX, mouseY: e.clientY };
    } else {
      onSelectNode(null);
      panDragRef.current = { startPanX: pan.x, startPanY: pan.y, mouseX: e.clientX, mouseY: e.clientY };
    }
  };

  const handleMouseMove = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    if (dragRef.current) {
      const dx = e.clientX - dragRef.current.mouseX;
      const dy = e.clientY - dragRef.current.mouseY;
      onMoveNode(dragRef.current.id, dragRef.current.startX + dx, dragRef.current.startY + dy);
    } else if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.mouseX;
      const dy = e.clientY - panDragRef.current.mouseY;
      setPan({ x: panDragRef.current.startPanX + dx, y: panDragRef.current.startPanY + dy });
    } else {
      const node = getNodeAt(cx, cy);
      hoverRef.current = node?.id || null;
      canvasRef.current.style.cursor = node ? "grab" : "default";
    }
  };

  const handleMouseUp = () => {
    dragRef.current = null;
    panDragRef.current = null;
  };

  return (
    <canvas
      ref={canvasRef}
      width={canvasSize.w}
      height={canvasSize.h}
      style={{ width: "100%", height: "100%", display: "block" }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    />
  );
}

// ── Detail Panel ──
function DetailPanel({ node, nodes, onClose, onSelectNode, onUpdateNode, similarNodes = [] }) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [editingBody, setEditingBody] = useState(false);
  const [titleValue, setTitleValue] = useState("");
  const [bodyValue, setBodyValue] = useState("");
  const titleRef = useRef(null);
  const bodyRef = useRef(null);

  // Sync local state when node changes
  useEffect(() => {
    if (node) {
      setTitleValue(node.title);
      setBodyValue(node.body);
      setEditingTitle(false);
      setEditingBody(false);
    }
  }, [node?.id]);

  if (!node) return null;
  const type = NODE_TYPES[node.type] || NODE_TYPES.idea;
  const connected = nodes.filter((n) => node.connections.includes(n.id));
  // Filter out explicitly connected nodes from semantic neighbors
  const semanticOnly = similarNodes.filter(
    (s) => !node.connections.includes(s.node.id)
  );

  const handleTitleSave = () => {
    if (titleValue.trim() && titleValue !== node.title) {
      onUpdateNode(node.id, { title: titleValue.trim() });
    }
    setEditingTitle(false);
  };

  const handleBodySave = () => {
    if (bodyValue !== node.body) {
      onUpdateNode(node.id, { body: bodyValue });
    }
    setEditingBody(false);
  };

  return (
    <div style={{
      position: "absolute", top: 16, right: 16, bottom: 16,
      width: 360, background: COLORS.surface,
      border: `1px solid ${COLORS.border}`,
      borderRadius: 16, padding: 28,
      display: "flex", flexDirection: "column", gap: 20,
      animation: "slideIn 0.3s ease",
      zIndex: 10, overflow: "auto",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 8,
          padding: "4px 12px", borderRadius: 20,
          background: type.color + "15",
          border: `1px solid ${type.color}30`,
          fontSize: 12, color: type.color, fontWeight: 500,
          letterSpacing: "0.03em",
        }}>
          <span>{type.icon}</span> {type.label}
        </div>
        <button onClick={onClose} style={{
          background: "none", border: "none", color: COLORS.dim,
          cursor: "pointer", fontSize: 18, padding: 4, lineHeight: 1,
        }}>✕</button>
      </div>

      {editingTitle ? (
        <input
          ref={titleRef}
          value={titleValue}
          onChange={(e) => setTitleValue(e.target.value)}
          onBlur={handleTitleSave}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleTitleSave();
            if (e.key === "Escape") { setTitleValue(node.title); setEditingTitle(false); }
          }}
          autoFocus
          style={{
            margin: 0, fontSize: 22, fontWeight: 700, color: COLORS.bright,
            fontFamily: '"Instrument Serif", Georgia, serif',
            lineHeight: 1.3, background: COLORS.void,
            border: `1px solid ${COLORS.accent}40`,
            borderRadius: 8, padding: "4px 8px", outline: "none",
            width: "100%",
          }}
        />
      ) : (
        <h2
          onClick={() => setEditingTitle(true)}
          style={{
            margin: 0, fontSize: 22, fontWeight: 700, color: COLORS.bright,
            fontFamily: '"Instrument Serif", Georgia, serif',
            lineHeight: 1.3, cursor: "text",
            padding: "4px 0", borderRadius: 8,
            transition: "background 0.15s",
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = COLORS.void}
          onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
        >{node.title}</h2>
      )}

      {editingBody ? (
        <textarea
          ref={bodyRef}
          value={bodyValue}
          onChange={(e) => setBodyValue(e.target.value)}
          onBlur={handleBodySave}
          onKeyDown={(e) => {
            if (e.key === "Escape") { setBodyValue(node.body); setEditingBody(false); }
          }}
          autoFocus
          style={{
            margin: 0, fontSize: 14, color: COLORS.text,
            lineHeight: 1.7, fontFamily: '"DM Sans", sans-serif',
            background: COLORS.void,
            border: `1px solid ${COLORS.accent}40`,
            borderRadius: 8, padding: "8px 10px", outline: "none",
            width: "100%", minHeight: 100, resize: "vertical",
          }}
        />
      ) : (
        <p
          onClick={() => setEditingBody(true)}
          style={{
            margin: 0, fontSize: 14, color: COLORS.text,
            lineHeight: 1.7, fontFamily: '"DM Sans", sans-serif',
            cursor: "text", padding: "8px 0", borderRadius: 8,
            transition: "background 0.15s",
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = COLORS.void}
          onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
        >{node.body || "Click to add content..."}</p>
      )}

      <div style={{
        padding: "12px 0", borderTop: `1px solid ${COLORS.border}`,
        fontSize: 12, color: COLORS.dim,
      }}>
        Created {timeAgo(node.created)}
      </div>

      {connected.length > 0 && (
        <div>
          <div style={{
            fontSize: 11, color: COLORS.dim, textTransform: "uppercase",
            letterSpacing: "0.08em", marginBottom: 10, fontWeight: 600,
          }}>
            Connected threads
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {connected.map((n) => {
              const nt = NODE_TYPES[n.type] || NODE_TYPES.idea;
              return (
                <button key={n.id} onClick={() => onSelectNode(n.id)} style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "10px 14px", borderRadius: 10,
                  background: COLORS.void, border: `1px solid ${COLORS.border}`,
                  cursor: "pointer", textAlign: "left", transition: "all 0.2s",
                }}>
                  <span style={{ color: nt.color, fontSize: 10 }}>{nt.icon}</span>
                  <span style={{ color: COLORS.text, fontSize: 13, fontFamily: '"DM Sans", sans-serif' }}>
                    {n.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {semanticOnly.length > 0 && (
        <div>
          <div style={{
            fontSize: 11, color: COLORS.link, textTransform: "uppercase",
            letterSpacing: "0.08em", marginBottom: 10, fontWeight: 600,
            display: "flex", alignItems: "center", gap: 6,
          }}>
            <span style={{ fontSize: 10 }}>◎</span> Semantic neighbors
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {semanticOnly.map(({ node: n, similarity }) => {
              const nt = NODE_TYPES[n.type] || NODE_TYPES.idea;
              return (
                <button key={n.id} onClick={() => onSelectNode(n.id)} style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "10px 14px", borderRadius: 10,
                  background: COLORS.linkGlow, border: `1px solid ${COLORS.link}20`,
                  cursor: "pointer", textAlign: "left", transition: "all 0.2s",
                }}>
                  <span style={{ color: nt.color, fontSize: 10 }}>{nt.icon}</span>
                  <span style={{ color: COLORS.text, fontSize: 13, fontFamily: '"DM Sans", sans-serif', flex: 1 }}>
                    {n.title}
                  </span>
                  <span style={{
                    fontSize: 11, color: COLORS.link,
                    fontFamily: '"DM Mono", monospace',
                  }}>
                    {(similarity * 100).toFixed(0)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ marginTop: "auto", paddingTop: 16, borderTop: `1px solid ${COLORS.border}` }}>
        <div style={{
          fontSize: 11, color: COLORS.dim, textTransform: "uppercase",
          letterSpacing: "0.08em", marginBottom: 10, fontWeight: 600,
        }}>
          AI Suggestion
        </div>
        <div style={{
          padding: 14, borderRadius: 10,
          background: `linear-gradient(135deg, ${COLORS.accentGlow}, ${COLORS.linkGlow})`,
          border: `1px solid ${COLORS.accent}20`,
          fontSize: 13, color: COLORS.text, lineHeight: 1.6,
          fontFamily: '"DM Sans", sans-serif',
        }}>
          <span style={{ color: COLORS.accent, fontWeight: 600 }}>⟡ Neuro thinks:</span>{" "}
          {node.id === "1" && "This thread connects to 3 active ideas. Consider exploring how CRDTs + local AI could create a 'thinking mesh' — multiple devices, one mind."}
          {node.id === "2" && "Automerge's new WASM bindings make browser-native CRDTs viable. This could be the sync layer for a local-first knowledge graph."}
          {node.id === "3" && "WebGPU + quantized models (like llama.cpp in WASM) are closing the gap. The key insight: local AI doesn't need to be perfect — it needs to be private and fast."}
          {node.id === "4" && "IPFS content addressing + Merkle-DAGs would make every version of every thought permanent and verifiable. Git for your brain."}
          {node.id === "5" && "SQLite + markdown files might be the ideal combo. The database for queries, the files for portability. Both local, both durable."}
          {node.id === "6" && "With ONNX Runtime in-browser, you could embed notes in real-time as you type. Nearest-neighbor search surfaces 'forgotten' connections."}
          {node.id === "7" && "Zooming might be the answer. Graphs at macro scale, ordered lists when you zoom into a cluster. Fractal organization."}
          {node.id === "8" && "Research on spatial memory (Method of Loci) confirms this. Persistent canvas position = 40% better recall vs. linear lists."}
          {node.id === "9" && "The neural metaphor is powerful. Nodes (neurons), edges (synapses), activation (attention). Thinking as signal propagation."}
        </div>
      </div>
    </div>
  );
}

// ── Command Palette ──
function CommandPalette({ isOpen, onClose, onAction, nodes }) {
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const actions = [
    { id: "new-idea", label: "New Idea", icon: "◆", color: COLORS.accent, type: "idea" },
    { id: "new-note", label: "New Note", icon: "■", color: COLORS.link, type: "note" },
    { id: "new-question", label: "New Question", icon: "▲", color: COLORS.warm, type: "question" },
    { id: "new-insight", label: "New Insight", icon: "●", color: COLORS.rose, type: "insight" },
  ];

  const matchingNodes = query
    ? nodes.filter((n) => n.title.toLowerCase().includes(query.toLowerCase()))
    : [];

  const matchingActions = query
    ? actions.filter((a) => a.label.toLowerCase().includes(query.toLowerCase()))
    : actions;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)",
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        paddingTop: 140, zIndex: 100, backdropFilter: "blur(8px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 480, background: COLORS.surface,
          border: `1px solid ${COLORS.border}`,
          borderRadius: 16, overflow: "hidden",
          boxShadow: "0 24px 80px rgba(0,0,0,0.5)",
          animation: "fadeUp 0.2s ease",
        }}
      >
        <div style={{ padding: "16px 20px", borderBottom: `1px solid ${COLORS.border}` }}>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && matchingActions.length > 0) {
                onAction(matchingActions[0]);
                onClose();
              }
            }}
            placeholder="What are you thinking about?"
            style={{
              width: "100%", background: "none", border: "none", outline: "none",
              fontSize: 16, color: COLORS.bright,
              fontFamily: '"DM Sans", sans-serif',
            }}
          />
        </div>
        <div style={{ padding: 8, maxHeight: 320, overflow: "auto" }}>
          {matchingActions.map((a) => (
            <button
              key={a.id}
              onClick={() => { onAction(a); onClose(); }}
              style={{
                display: "flex", alignItems: "center", gap: 12,
                width: "100%", padding: "10px 14px",
                background: "none", border: "none", borderRadius: 10,
                cursor: "pointer", textAlign: "left", color: COLORS.text,
                fontSize: 14, fontFamily: '"DM Sans", sans-serif',
                transition: "background 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.surfaceHover)}
              onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
            >
              <span style={{ color: a.color, fontSize: 12 }}>{a.icon}</span>
              {a.label}
              <span style={{ marginLeft: "auto", fontSize: 11, color: COLORS.dim }}>Create</span>
            </button>
          ))}
          {matchingNodes.length > 0 && (
            <>
              <div style={{
                padding: "8px 14px 4px", fontSize: 11, color: COLORS.dim,
                textTransform: "uppercase", letterSpacing: "0.06em",
              }}>
                Existing threads
              </div>
              {matchingNodes.slice(0, 5).map((n) => {
                const nt = NODE_TYPES[n.type] || NODE_TYPES.idea;
                return (
                  <button
                    key={n.id}
                    onClick={() => { onAction({ type: "navigate", nodeId: n.id }); onClose(); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 12,
                      width: "100%", padding: "10px 14px",
                      background: "none", border: "none", borderRadius: 10,
                      cursor: "pointer", textAlign: "left", color: COLORS.text,
                      fontSize: 14, fontFamily: '"DM Sans", sans-serif',
                      transition: "background 0.15s",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.surfaceHover)}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                  >
                    <span style={{ color: nt.color, fontSize: 10 }}>{nt.icon}</span>
                    {n.title}
                    <span style={{ marginLeft: "auto", fontSize: 11, color: COLORS.dim }}>Go to</span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Stats bar ──
function StatsBar({ nodes, modelReady, modelLoading, loadProgress }) {
  const typeCounts = useMemo(() => {
    const counts = {};
    nodes.forEach((n) => {
      counts[n.type] = (counts[n.type] || 0) + 1;
    });
    return counts;
  }, [nodes]);

  const connectionCount = useMemo(() => {
    const seen = new Set();
    nodes.forEach((n) => {
      n.connections.forEach((c) => {
        const key = [n.id, c].sort().join("-");
        seen.add(key);
      });
    });
    return seen.size;
  }, [nodes]);

  const embeddedCount = useMemo(() => {
    return nodes.filter((n) => n.embedding).length;
  }, [nodes]);

  return (
    <div style={{
      position: "absolute", bottom: 16, left: 16,
      display: "flex", gap: 16, alignItems: "center",
      padding: "10px 18px", borderRadius: 12,
      background: COLORS.surface + "e0",
      border: `1px solid ${COLORS.border}`,
      backdropFilter: "blur(12px)",
      fontSize: 12, color: COLORS.dim,
      fontFamily: '"DM Mono", monospace',
      zIndex: 5,
    }}>
      {Object.entries(NODE_TYPES).map(([key, t]) => (
        <span key={key} style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ color: t.color, fontSize: 9 }}>{t.icon}</span>
          {typeCounts[key] || 0}
        </span>
      ))}
      <span style={{ color: COLORS.border }}>│</span>
      <span>{connectionCount} threads</span>
      <span style={{ color: COLORS.border }}>│</span>
      {modelLoading ? (
        <span style={{ color: COLORS.warm, display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ animation: "pulse 1.5s infinite" }}>◎</span>
          loading model {loadProgress}%
        </span>
      ) : modelReady ? (
        <span style={{ color: COLORS.link, display: "flex", alignItems: "center", gap: 5 }}>
          ◎ {embeddedCount}/{nodes.length} embedded
        </span>
      ) : (
        <span style={{ color: COLORS.dim }}>◎ no model</span>
      )}
      <span style={{ color: COLORS.border }}>│</span>
      <span style={{ color: COLORS.accent }}>⟡ local</span>
    </div>
  );
}

const STORAGE_KEY = "neuro-graph";

function loadFromStorage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error("Failed to load from localStorage:", e);
  }
  return SEED_NODES;
}

function saveToStorage(nodes) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nodes));
  } catch (e) {
    console.error("Failed to save to localStorage:", e);
  }
}

// ── Main App ──
export default function Neuro() {
  const [nodes, setNodes] = useState(loadFromStorage);
  const [selectedId, setSelectedId] = useState(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const selectedNode = nodes.find((n) => n.id === selectedId) || null;

  // Persist to localStorage on every change
  useEffect(() => {
    saveToStorage(nodes);
  }, [nodes]);

  // Embeddings hook - must be before functions that use modelReady/embedNode
  const {
    modelReady,
    modelLoading,
    loadProgress,
    embedNode,
    embedAllNodes,
    getSimilarNodes,
  } = useEmbeddings(nodes, setNodes);

  // Parse markdown file into a node
  const parseMarkdown = useCallback((content, filename) => {
    const lines = content.split("\n");
    let title = filename.replace(/\.md$/i, "");
    let bodyStart = 0;

    // Extract title from first heading
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith("# ")) {
        title = line.slice(2).trim();
        bodyStart = i + 1;
        break;
      }
      if (line.startsWith("## ") || line.startsWith("### ")) {
        title = line.replace(/^#+\s*/, "").trim();
        bodyStart = i + 1;
        break;
      }
    }

    const body = lines.slice(bodyStart).join("\n").trim();
    return { title, body };
  }, []);

  // Import markdown files
  const importMarkdownFiles = useCallback(async (files) => {
    const newNodes = [];
    const baseAngle = Math.random() * Math.PI * 2;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.name.endsWith(".md") && !file.name.endsWith(".markdown")) continue;

      const content = await file.text();
      const { title, body } = parseMarkdown(content, file.name);

      const angle = baseAngle + (i * Math.PI * 2) / Math.max(files.length, 1);
      const dist = 150 + Math.random() * 100;

      newNodes.push({
        id: String(Date.now() + i),
        type: "note",
        title,
        body,
        x: -pan.x + Math.cos(angle) * dist,
        y: -pan.y + Math.sin(angle) * dist,
        connections: [],
        created: Date.now(),
        embedding: null,
      });
    }

    if (newNodes.length > 0) {
      setNodes((prev) => [...prev, ...newNodes]);
      // Embed the new nodes
      if (modelReady) {
        newNodes.forEach((n, i) => {
          setTimeout(() => embedNode(n.id), 100 * (i + 1));
        });
      }
    }
  }, [pan, parseMarkdown, modelReady, embedNode]);

  // Export graph as JSON
  const exportGraph = useCallback(() => {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      nodes: nodes,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `neuro-graph-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [nodes]);

  // Import graph from JSON
  const importGraph = useCallback(async (file) => {
    try {
      const content = await file.text();
      const data = JSON.parse(content);

      // Validate structure
      if (data.nodes && Array.isArray(data.nodes)) {
        setNodes(data.nodes);
        // Re-embed nodes that need it
        if (modelReady) {
          data.nodes.forEach((n, i) => {
            if (!n.embedding) {
              setTimeout(() => embedNode(n.id), 100 * (i + 1));
            }
          });
        }
      }
    } catch (e) {
      console.error("Failed to import JSON:", e);
    }
  }, [modelReady, embedNode]);

  // Handle file input (markdown or JSON)
  const handleFiles = useCallback(async (files) => {
    const mdFiles = [];
    for (const file of files) {
      if (file.name.endsWith(".json")) {
        await importGraph(file);
      } else if (file.name.endsWith(".md") || file.name.endsWith(".markdown")) {
        mdFiles.push(file);
      }
    }
    if (mdFiles.length > 0) {
      importMarkdownFiles(mdFiles);
    }
  }, [importGraph, importMarkdownFiles]);

  // Embed all seed nodes when model becomes ready
  const hasEmbeddedSeedNodes = useRef(false);
  useEffect(() => {
    if (modelReady && !hasEmbeddedSeedNodes.current) {
      hasEmbeddedSeedNodes.current = true;
      embedAllNodes();
    }
  }, [modelReady, embedAllNodes]);

  // Get similar nodes for selected node
  const similarNodes = useMemo(() => {
    if (!selectedId || !modelReady) return [];
    return getSimilarNodes(selectedId, 5);
  }, [selectedId, modelReady, getSimilarNodes]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setCommandOpen(false);
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const handleMoveNode = useCallback((id, x, y) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, x, y } : n)));
  }, []);

  const handleUpdateNode = useCallback((id, updates) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...updates } : n)));
    // Re-embed if content changed
    if (updates.title !== undefined || updates.body !== undefined) {
      if (modelReady) {
        setTimeout(() => embedNode(id), 100);
      }
    }
  }, [modelReady, embedNode]);

  const handleAction = useCallback(
    (action) => {
      if (action.type === "navigate") {
        setSelectedId(action.nodeId);
        const target = nodes.find((n) => n.id === action.nodeId);
        if (target) setPan({ x: -target.x, y: -target.y });
        return;
      }
      const angle = Math.random() * Math.PI * 2;
      const dist = 120 + Math.random() * 100;
      const newNodeId = String(Date.now());
      const newNode = {
        id: newNodeId,
        type: action.type,
        title: `Untitled ${action.type}`,
        body: "Start writing your thought here...",
        x: -pan.x + Math.cos(angle) * dist,
        y: -pan.y + Math.sin(angle) * dist,
        connections: selectedId ? [selectedId] : [],
        created: Date.now(),
        embedding: null,
      };
      setNodes((prev) => {
        const updated = [...prev, newNode];
        if (selectedId) {
          return updated.map((n) =>
            n.id === selectedId
              ? { ...n, connections: [...n.connections, newNode.id] }
              : n
          );
        }
        return updated;
      });
      setSelectedId(newNodeId);
      // Embed the new node
      if (modelReady) {
        setTimeout(() => embedNode(newNodeId), 100);
      }
    },
    [nodes, selectedId, pan, modelReady, embedNode]
  );

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    if (e.currentTarget === e.target) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    handleFiles(files);
    e.target.value = "";
  };

  return (
    <div
      style={{
        width: "100vw", height: "100vh", background: COLORS.void,
        fontFamily: '"DM Sans", sans-serif',
        position: "relative", overflow: "hidden",
        userSelect: "none",
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400&family=DM+Sans:wght@400;500;600;700&family=Instrument+Serif&display=swap');
        * { box-sizing: border-box; margin: 0; }
        @keyframes slideIn {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 0.5; }
          50% { opacity: 1; }
        }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${COLORS.border}; border-radius: 4px; }
      `}</style>

      {/* Header */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0,
        padding: "16px 24px", display: "flex", alignItems: "center",
        justifyContent: "space-between", zIndex: 10,
        background: `linear-gradient(to bottom, ${COLORS.void}, transparent)`,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: `linear-gradient(135deg, ${COLORS.accent}20, ${COLORS.link}20)`,
            border: `1px solid ${COLORS.accent}30`,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 14, color: COLORS.accent,
          }}>⟡</div>
          <span style={{
            fontSize: 18, fontWeight: 700, color: COLORS.bright,
            fontFamily: '"Instrument Serif", Georgia, serif',
            letterSpacing: "-0.01em",
          }}>Neuro</span>
          <span style={{
            fontSize: 11, color: COLORS.dim, padding: "2px 8px",
            borderRadius: 6, background: COLORS.surface,
            border: `1px solid ${COLORS.border}`,
            fontFamily: '"DM Mono", monospace',
          }}>local-first</span>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,.json"
            multiple
            onChange={handleFileSelect}
            style={{ display: "none" }}
          />
          <button
            onClick={exportGraph}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "8px 12px", borderRadius: 10,
              background: COLORS.surface,
              border: `1px solid ${COLORS.border}`,
              color: COLORS.muted, fontSize: 13, cursor: "pointer",
              fontFamily: '"DM Sans", sans-serif',
              transition: "all 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = COLORS.warm + "50";
              e.currentTarget.style.color = COLORS.text;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = COLORS.border;
              e.currentTarget.style.color = COLORS.muted;
            }}
          >
            <span style={{ fontSize: 12 }}>↓</span>
            Export
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "8px 12px", borderRadius: 10,
              background: COLORS.surface,
              border: `1px solid ${COLORS.border}`,
              color: COLORS.muted, fontSize: 13, cursor: "pointer",
              fontFamily: '"DM Sans", sans-serif',
              transition: "all 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = COLORS.link + "50";
              e.currentTarget.style.color = COLORS.text;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = COLORS.border;
              e.currentTarget.style.color = COLORS.muted;
            }}
          >
            <span style={{ fontSize: 12 }}>↑</span>
            Import
          </button>
          <button
            onClick={() => setCommandOpen(true)}
            style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "8px 16px", borderRadius: 10,
              background: COLORS.surface,
              border: `1px solid ${COLORS.border}`,
              color: COLORS.muted, fontSize: 13, cursor: "pointer",
              fontFamily: '"DM Sans", sans-serif',
              transition: "all 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = COLORS.accent + "50";
              e.currentTarget.style.color = COLORS.text;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = COLORS.border;
              e.currentTarget.style.color = COLORS.muted;
            }}
          >
            <span style={{ fontSize: 14 }}>⟡</span>
            New thought
            <span style={{
              fontSize: 10, padding: "2px 6px", borderRadius: 4,
              background: COLORS.void, color: COLORS.dim,
              fontFamily: '"DM Mono", monospace',
            }}>⌘K</span>
          </button>
        </div>
      </div>

      {/* Graph */}
      <GraphCanvas
        nodes={nodes}
        selectedId={selectedId}
        onSelectNode={setSelectedId}
        onMoveNode={handleMoveNode}
        pan={pan}
        setPan={setPan}
      />

      {/* Detail Panel */}
      <DetailPanel
        node={selectedNode}
        nodes={nodes}
        onClose={() => setSelectedId(null)}
        onSelectNode={setSelectedId}
        onUpdateNode={handleUpdateNode}
        similarNodes={similarNodes}
      />

      {/* Stats */}
      <StatsBar
        nodes={nodes}
        modelReady={modelReady}
        modelLoading={modelLoading}
        loadProgress={loadProgress}
      />

      {/* Command Palette */}
      <CommandPalette
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        onAction={handleAction}
        nodes={nodes}
      />

      {/* Keyboard hint */}
      <div style={{
        position: "absolute", bottom: 16, right: selectedNode ? 392 : 16,
        fontSize: 11, color: COLORS.dim,
        fontFamily: '"DM Mono", monospace',
        padding: "6px 12px", borderRadius: 8,
        background: COLORS.surface + "80",
        border: `1px solid ${COLORS.border}`,
        backdropFilter: "blur(8px)",
        transition: "right 0.3s ease",
        zIndex: 5,
      }}>
        Drag nodes · Pan canvas · ⌘K new thought · Drop .md files to import
      </div>

      {/* Drop zone overlay */}
      {isDragging && (
        <div style={{
          position: "absolute", inset: 0, zIndex: 200,
          background: "rgba(0,0,0,0.7)",
          backdropFilter: "blur(8px)",
          display: "flex", alignItems: "center", justifyContent: "center",
          pointerEvents: "none",
        }}>
          <div style={{
            padding: "40px 60px", borderRadius: 20,
            border: `2px dashed ${COLORS.link}`,
            background: COLORS.linkGlow,
            textAlign: "center",
          }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>↓</div>
            <div style={{
              fontSize: 20, fontWeight: 600, color: COLORS.bright,
              fontFamily: '"DM Sans", sans-serif',
            }}>Drop markdown files</div>
            <div style={{
              fontSize: 14, color: COLORS.muted, marginTop: 8,
              fontFamily: '"DM Sans", sans-serif',
            }}>Each .md file becomes a node in your graph</div>
          </div>
        </div>
      )}
    </div>
  );
}
