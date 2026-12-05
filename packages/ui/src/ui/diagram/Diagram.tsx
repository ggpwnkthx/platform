import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Node,
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DiagramLayout } from './layout.ts'
import { type DiagramModel, type DiagramTable, neighboursOf } from './model.ts'
import { edgeTypes, focusOf, nodeTypes } from './nodes.tsx'

/**
 * How the view is fitted to the diagram: the whole of it, and no further out than the cards
 * can be read at. A schema too big for the page is panned over, with the map beside it.
 */
const fitOptions = { padding: 0.05, minZoom: 0.75, maxZoom: 1, duration: 0 } as const

/**
 * The diagram of a schema: the cards, the keys between them, and the legend. A table that is
 * under the pointer keeps its neighbours in sight and the rest of the diagram out of the way,
 * which is what a schema of any size needs.
 */
export function Diagram(props: {
  model: DiagramModel
  layout: DiagramLayout | null
  /** A table was opened: it is administered where it is. */
  onOpen: (table: DiagramTable) => void
  /** A card was clicked: a folded table opens its columns, an open one folds them away. */
  onFold: (table: DiagramTable) => void
}) {
  return (
    <ReactFlowProvider>
      <DiagramFlow {...props} />
    </ReactFlowProvider>
  )
}

function DiagramFlow(props: {
  model: DiagramModel
  layout: DiagramLayout | null
  onOpen: (table: DiagramTable) => void
  onFold: (table: DiagramTable) => void
}) {
  const { model, layout } = props
  const [focus, setFocus] = useState<string | null>(null)
  const near = useMemo(() => (focus ? neighboursOf(model, focus) : null), [focus, model])
  const { fitView } = useReactFlow()
  const ready = useNodesInitialized()

  const nodes = useMemo<Node[]>(() => {
    if (!layout) return []
    // The schemas' boxes first, so that the cards are drawn over them.
    const boxes = layout.groups.map((group) => ({
      id: group.id,
      type: 'group' as const,
      className: 'diagram-schema-node',
      position: { x: group.x, y: group.y },
      data: {
        schema: model.schemas.find((s) => s.name === group.schema)?.title ?? group.schema,
        elsewhere: group.schema !== model.schema,
      },
      style: { width: group.width, height: group.height, pointerEvents: 'none' as const },
      draggable: false,
      selectable: false,
      zIndex: -1,
    }))
    const cards = model.tables.map((table) => {
      const at = layout.tables[table.id]
      return {
        id: table.id,
        type: 'table' as const,
        className: 'diagram-card',
        position: { x: at?.x ?? 0, y: at?.y ?? 0 },
        data: { table },
        draggable: false,
        selectable: false,
      }
    })
    return [...boxes, ...cards]
  }, [layout, model])

  const edges = useMemo(() => {
    if (!layout) return []
    return layout.edges.map((route) => {
      const key = model.edges.find((e) => e.id === route.id)
      const color = route.cross ? 'var(--platform-muted)' : 'var(--platform-key)'
      return {
        id: route.id,
        type: 'key' as const,
        source: key?.from.table ?? '',
        target: key?.to.table ?? '',
        sourceHandle: key?.from.column ? `out::${key.from.column}` : 'out',
        targetHandle: key?.to.column ? `in::${key.to.column}` : 'in',
        data: {
          ...route,
          from: key?.from.table ?? '',
          to: key?.to.table ?? '',
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      }
    })
  }, [layout, model])

  // The cards arrive after the first paint, ELK having said where they go: the view is fitted
  // to them once they are measured. The view is not fitted further than the diagram can be
  // read at: a schema too big for the page is panned over, with the map beside it to say
  // where the reader is.
  useEffect(() => {
    if (ready && layout) fitView(fitOptions)
  }, [ready, layout, fitView])

  const open = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      const table = model.tables.find((t) => t.id === node.id)
      // A table of another schema is shown here, but it is administered there.
      if (!table || table.elsewhere) return
      props.onOpen(table)
    },
    [props, model]
  )

  // A card with columns left out opens them, and folds them away again.
  const fold = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      const table = model.tables.find((t) => t.id === node.id)
      if (!table?.foldable) return
      props.onFold(table)
    },
    [props, model]
  )

  return (
    <focusOf.Provider value={{ focus, near }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={fitOptions}
        minZoom={0.2}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        onNodeMouseEnter={(_event, node) => setFocus(node.id)}
        onNodeMouseLeave={() => setFocus(null)}
        onNodeClick={fold}
        onNodeDoubleClick={open}
        attributionPosition="bottom-left"
        aria-label={`Diagram of ${model.schema}`}
      >
        <Background gap={20} size={1.2} />
        <Panel position="top-right" className="diagram-legend">
          <div className="diagram-legend-row">
            <span className="diagram-legend-mark key" />a column that holds a key
          </div>
          <div className="diagram-legend-row">
            <span className="diagram-legend-mark pointed" />a column a key points at
          </div>
          <div className="diagram-legend-row">
            <span className="diagram-legend-mark elsewhere" />a table in another schema
          </div>
        </Panel>
        <MiniMap
          pannable
          zoomable
          nodeColor={(node) => (node.type === 'group' ? 'transparent' : 'var(--platform-surface)')}
          nodeStrokeColor={() => 'var(--platform-border)'}
          maskColor="color-mix(in srgb, var(--mantine-color-text) 12%, transparent)"
        />
        <Controls showInteractive={false} />
      </ReactFlow>
    </focusOf.Provider>
  )
}
