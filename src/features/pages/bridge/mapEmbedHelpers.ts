import type { NodeRow } from '@/lib/database.types'

export const EMBED_SUBTREE_GRAPH_LIMIT = 60

export interface SubtreeEntry {
  node: NodeRow
  depth: number
}

/** Collects a map node and its descendants in tree order (`<=` deterministic). */
export function collectSubtreeEntries(
  nodes: Record<string, NodeRow>,
  rootId: string,
): SubtreeEntry[] {
  const root = nodes[rootId]
  if (!root) return []

  const kids = new Map<string, NodeRow[]>()
  for (const n of Object.values(nodes)) {
    if (!n.parent_id) continue
    const list = kids.get(n.parent_id) ?? []
    list.push(n)
    kids.set(n.parent_id, list)
  }
  for (const list of kids.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
  }

  const out: SubtreeEntry[] = []
  const seen = new Set<string>()
  const walk = (node: NodeRow, depth: number) => {
    if (seen.has(node.id)) return
    seen.add(node.id)
    out.push({ node, depth })
    for (const child of kids.get(node.id) ?? []) {
      walk(child, depth + 1)
    }
  }
  walk(root, 0)
  return out
}

/** Large subtrees (> 60 nodes) render as a clean outline list to keep pages fast. */
export function resolveEmbedDisplayMode(nodeCount: number): 'graph' | 'outline' {
  return nodeCount <= EMBED_SUBTREE_GRAPH_LIMIT ? 'graph' : 'outline'
}
