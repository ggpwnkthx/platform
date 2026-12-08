import {
  Background,
  Controls,
  type Edge,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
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

const none = new Map<string, string>()
/** The colour of a line between two cards: the theme's quiet words. */
const line = 'var(--platform-muted)'

/**
 * How the view is fitted to the graph: the whole of it where a card can still be read, and
 * from its start, at the least a card can be read at, where it cannot. A flow too tall for
 * the page is scrolled from its start, and given the controls to zoom and to fit it again.
 */
const fitOptions = { minZoom: 0.75, maxZoom: 1 } as const
/** The room left around a graph that starts at the corner of the board. */
const margin = 24
/** How many cards a drawing may hold before it is given a map of itself. */
const mapped = 12

interface GraphProps {
  model: WorkflowModel
  layout: WorkflowLayout
  /** The card that starts the flow drawn: the "when" of it. */
  start?: string
  /** Why each card is in the flow, said on the card: the layout was given the same. */
  reasons?: Map<string, string>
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
  const { setViewport } = useReactFlow()
  const width = useViewportStore((store) => store.width)
  const height = useViewportStore((store) => store.height)
  // A card that is no longer drawn — the pointer was on it when another flow was chosen —
  // keeps nothing in sight, and puts nothing out of the way.
  const focus = props.model.nodes.some((node) => node.id === props.focus) ? props.focus : null
  const near = useMemo(
    () => (focus ? neighboursOf(props.model, focus) : null),
    [props.model, focus]
  )
  const reasons = props.reasons ?? none
  const nodes = useMemo<WorkflowFlowNode[]>(
    () =>
      props.model.nodes.map((node) => ({
        id: node.id,
        type: 'workflow' as const,
        position: props.layout.nodes[node.id] ?? { x: 0, y: 0 },
        data: { node, reason: reasons.get(node.id), start: node.id === props.start },
      })),
    [props.model, props.layout, reasons, props.start]
  )
  // The view is fitted once to each thing drawn — a flow chosen — and again when the board
  // itself changes size, as it does when a step's details open beside it. What does not fit
  // is drawn from its start at a size a card can be read at, and is given the controls. The
  // layout says how large the drawing is, so the view is worked out from it and waits on no
  // measuring of the cards.
  const [fits, setFits] = useState(true)
  const fitted = useRef<{ nodes: WorkflowFlowNode[]; width: number; height: number } | null>(null)
  useEffect(() => {
    if (!width || !height) return
    const seen = fitted.current
    if (seen?.nodes === nodes && seen.width === width && seen.height === height) return
    fitted.current = { nodes, width, height }
    const whole = Math.min(
      width / (props.layout.width + 2 * margin),
      height / (props.layout.height + 2 * margin)
    )
    setFits(whole >= fitOptions.minZoom)
    if (whole < fitOptions.minZoom) {
      void setViewport({ x: margin, y: margin, zoom: fitOptions.minZoom })
      return
    }
    // The whole of it, in the middle of the board, and no larger than it is.
    const zoom = Math.min(whole, fitOptions.maxZoom)
    const places = Object.values(props.layout.nodes)
    const left = Math.min(...places.map((place) => place.x))
    const top = Math.min(...places.map((place) => place.y))
    void setViewport({
      x: (width - (props.layout.width + left) * zoom) / 2,
      y: (height - (props.layout.height + top) * zoom) / 2,
      zoom,
    })
  }, [nodes, setViewport, width, height, props.layout])
  const edges = useMemo<Edge[]>(
    () =>
      props.model.edges.map((edge) => {
        const away = !!near && !(near.has(edge.from) && near.has(edge.to))
        return {
          id: edge.id,
          source: edge.from,
          target: edge.to,
          // What the line is — calls, reads — is said on the card it ends at.
          ariaLabel: `${edge.from} ${edge.kind} ${edge.to}`,
          type: 'smoothstep',
          // The lines are what the flow is read along: drawn in the colour of quiet words,
          // which is seen on the board, and not in the colour of a border, which is not.
          style: {
            stroke: line,
            strokeWidth: 1.5,
            strokeDasharray: dashOf[edge.source],
            opacity: away ? 0.12 : 1,
          },
          markerEnd: { type: MarkerType.ArrowClosed, color: line },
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
