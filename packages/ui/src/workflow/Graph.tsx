import {
  Background,
  Controls,
  type Edge,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  useViewportStore,
} from '@xyflow/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Board as BoardContext,
  dashOf,
  Focus,
  nodeTypes,
  type WorkflowFlowNode,
} from '../ui/workflow/nodes.tsx'
import type { WorkflowLayout } from './layout.ts'
import { neighboursOf, type WorkflowModel, type WorkflowNode } from './model.ts'

/**
 * How the view is fitted to the graph: the whole of it where a card can still be read, and
 * from its start, at the least a card can be read at, where it cannot. A flow too tall for
 * the page is scrolled from its start, and given the controls to zoom and to fit it again.
 */
const fitOptions = { padding: 0.05, minZoom: 0.75, maxZoom: 1, duration: 0 } as const
/** The room left around a graph that starts at the corner of the board. */
const margin = 24
/** How many cards a drawing may hold before it is given a map of itself. */
const mapped = 12

interface GraphProps {
  model: WorkflowModel
  layout: WorkflowLayout
  /** The card the pointer is over: what it touches stays in sight. */
  focus: string | null
  /** The card whose details are open beside the board. */
  selected: string | null
  onFocus: (id: string | null) => void
  onOpen: (id: string) => void
  /** Adds a step after a card; left out where nothing may be added. */
  onAdd?: (node: WorkflowNode) => void
  /** Whether anything may be added after a card at all. */
  canAdd?: (node: WorkflowNode) => boolean
}

/** The steps of a flow, drawn by React Flow from where ELK put the cards. */
export function Graph(props: GraphProps) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  )
}

function Flow(props: GraphProps) {
  const { fitView, setViewport } = useReactFlow()
  const width = useViewportStore((store) => store.width)
  const height = useViewportStore((store) => store.height)
  const ready = useNodesInitialized()
  // A card that is no longer drawn — the pointer was on it when another flow was chosen —
  // keeps nothing in sight, and puts nothing out of the way.
  const focus = props.model.nodes.some((node) => node.id === props.focus) ? props.focus : null
  const near = useMemo(
    () => (focus ? neighboursOf(props.model, focus) : null),
    [props.model, focus]
  )
  const nodes = useMemo<WorkflowFlowNode[]>(
    () =>
      props.model.nodes.map((node) => ({
        id: node.id,
        type: 'workflow' as const,
        position: props.layout.nodes[node.id] ?? { x: 0, y: 0 },
        data: { node },
      })),
    [props.model, props.layout]
  )
  // The view is fitted once to each thing drawn — a flow chosen — and again when the board
  // itself changes size, as it does when a step's details open beside it. What does not fit
  // is drawn from its start at a size a card can be read at, and is given the controls.
  const [fits, setFits] = useState(true)
  const fitted = useRef<{ nodes: WorkflowFlowNode[]; width: number; height: number } | null>(null)
  useEffect(() => {
    if (!ready) return
    const seen = fitted.current
    if (seen?.nodes === nodes && seen.width === width && seen.height === height) return
    fitted.current = { nodes, width, height }
    const whole = Math.min(
      width / (props.layout.width + 2 * margin),
      height / (props.layout.height + 2 * margin)
    )
    setFits(whole >= fitOptions.minZoom)
    if (whole >= fitOptions.minZoom) void fitView(fitOptions)
    else void setViewport({ x: margin, y: margin, zoom: fitOptions.minZoom })
  }, [ready, nodes, fitView, setViewport, width, height, props.layout])
  const edges = useMemo<Edge[]>(
    () =>
      props.model.edges.map((edge) => {
        const away = !!near && !(near.has(edge.from) && near.has(edge.to))
        return {
          id: edge.id,
          source: edge.from,
          target: edge.to,
          label: edge.kind,
          type: 'smoothstep',
          style: { strokeDasharray: dashOf[edge.source], opacity: away ? 0.12 : 1 },
          markerEnd: { type: MarkerType.ArrowClosed },
        }
      }),
    [props.model, near]
  )
  const drawn = useMemo(
    () => ({
      selected: props.selected,
      onAdd: props.onAdd ?? null,
      canAdd: props.canAdd ?? null,
    }),
    [props.selected, props.onAdd, props.canAdd]
  )
  return (
    <Focus.Provider value={{ focus, near }}>
      <BoardContext.Provider value={drawn}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          minZoom={0.2}
          nodesDraggable={false}
          onNodeClick={(_event, node) => props.onOpen(node.id)}
          onNodeMouseEnter={(_event, node) => props.onFocus(node.id)}
          onNodeMouseLeave={() => props.onFocus(null)}
          proOptions={{ hideAttribution: true }}
          aria-label="Workflow graph"
        >
          <Background />
          {!fits && <Controls showInteractive={false} />}
          {nodes.length > mapped && <MiniMap pannable zoomable />}
        </ReactFlow>
      </BoardContext.Provider>
    </Focus.Provider>
  )
}
