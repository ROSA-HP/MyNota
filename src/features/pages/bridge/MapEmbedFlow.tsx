import { useMemo } from 'react'
import { ReactFlow, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { SubtreeEntry } from './mapEmbedHelpers'

export default function MapEmbedFlow({
  entries,
  height,
}: {
  entries: SubtreeEntry[]
  height: number
}) {
  const { nodes, edges } = useMemo(() => {
    const byDepthCount = new Map<number, number>()
    const rfNodes: Node[] = []
    const rfEdges: Edge[] = []

    for (const { node, depth } of entries) {
      const rowIdx = byDepthCount.get(depth) ?? 0
      byDepthCount.set(depth, rowIdx + 1)
      rfNodes.push({
        id: node.id,
        position: { x: depth * 210, y: rowIdx * 72 },
        data: { label: node.title || '…' },
        style: {
          width: 175,
          borderRadius: 10,
          border: '2px solid var(--line, #121c1b)',
          background: node.level === 'section' ? 'var(--ch-mint, #a7f3d0)' : 'var(--surface, #fff)',
          color: 'var(--ink, #121c1b)',
          fontSize: 12,
          fontWeight: 700,
          padding: '6px 10px',
        },
        draggable: false,
        selectable: false,
        connectable: false,
      })
      if (depth > 0 && node.parent_id) {
        rfEdges.push({
          id: `${node.parent_id}-${node.id}`,
          source: node.parent_id,
          target: node.id,
          type: 'smoothstep',
        })
      }
    }

    return { nodes: rfNodes, edges: rfEdges }
  }, [entries])

  return (
    <div style={{ height }} className="w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
      />
    </div>
  )
}
