// ─────────────────────────────────────────────
// EMBEDDINGS — On-device semantic similarity
// Uses Transformers.js with all-MiniLM-L6-v2
// ─────────────────────────────────────────────

import { pipeline } from "@xenova/transformers";

let extractor = null;
let loadingPromise = null;

/**
 * Lazily loads the embedding model (only on first use)
 * Model: Xenova/all-MiniLM-L6-v2 — 23M params, 384-dim embeddings
 * ~20MB download on first load, then cached by browser
 */
export async function loadModel(onProgress) {
  if (extractor) return extractor;

  if (loadingPromise) return loadingPromise;

  loadingPromise = pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
    progress_callback: onProgress,
  });

  extractor = await loadingPromise;
  return extractor;
}

/**
 * Check if model is ready without triggering a load
 */
export function isModelReady() {
  return extractor !== null;
}

/**
 * Embed text into a 384-dimensional vector
 * @param {string} text - Text to embed
 * @returns {Promise<number[]>} - 384-dim embedding vector
 */
export async function embed(text) {
  if (!text || text.trim().length === 0) {
    return null;
  }

  const model = await loadModel();
  const output = await model(text, { pooling: "mean", normalize: true });

  // Convert to regular array for storage
  return Array.from(output.data);
}

/**
 * Calculate cosine similarity between two embedding vectors
 * @param {number[]} a - First embedding
 * @param {number[]} b - Second embedding
 * @returns {number} - Similarity score between -1 and 1
 */
export function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Find nodes most similar to a given embedding
 * @param {number[]} embedding - The query embedding
 * @param {Array} nodes - All nodes to search through
 * @param {string} excludeId - Node ID to exclude (typically the source node)
 * @param {number} topK - Number of results to return
 * @returns {Array<{node: object, similarity: number}>} - Sorted by similarity
 */
export function findSimilar(embedding, nodes, excludeId, topK = 5) {
  if (!embedding) return [];

  const scored = nodes
    .filter((n) => n.id !== excludeId && n.embedding)
    .map((node) => ({
      node,
      similarity: cosineSimilarity(embedding, node.embedding),
    }))
    .filter((item) => item.similarity > 0.3) // Minimum threshold
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);

  return scored;
}
