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
import { Board as BoardContext, nodeTypes, type StepFlowNode } from '../ui/workflow/nodes.tsx'
import type { PlanLayout } from './layout.ts'
import type { PlanModel, StepNode } from './model.ts'

/** The colour of a line between two cards: the theme's quiet words. */
const line = 'var(--platform-muted)'

/**
 * How the view is fitted to the plan: the whole of it where a card can still be read, and
 * from its start, at the least a card can be read at, where it cannot. A plan too tall for
 * the page is scrolled from its start, and given the controls to zoom and to fit it again.
 */
const fitOptions = { minZoom: 0.75, maxZoom: 1 } as const
/** The room left around a plan that starts at the corner of the board. */
const margin = 24
/** How many cards a drawing may hold before it is given a map of itself. */
const mapped = 12

interface GraphProps {
  model: PlanModel
  layout: PlanLayout
  /** The step whose details are open beside the board. */
  selected: string | null
  onOpen: (id: string) => void
  /** Adds a step after a card; left out where nothing may be added. */
  onAdd?: (node: StepNode) => void
  /** Whether anything may be added after a card at all. */
  canAdd?: (node: StepNode) => boolean
}

/** The steps of a plan, drawn by React Flow from where ELK put the cards. */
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
  const nodes = useMemo<StepFlowNode[]>(
    () =>
      props.model.nodes.map((node) => ({
        id: node.id,
        type: 'step' as const,
        position: props.layout.nodes[node.id] ?? { x: 0, y: 0 },
        data: { node },
      })),
    [props.model, props.layout]
  )
  // The view is fitted once to each thing drawn — a plan chosen — and again when the board
  // itself changes size, as it does when a step's details open beside it. What does not fit
  // is drawn from its start at a size a card can be read at, and is given the controls. The
  // layout says how large the drawing is, so the view is worked out from it and waits on no
  // measuring of the cards.
  const [fits, setFits] = useState(true)
  const fitted = useRef<{ nodes: StepFlowNode[]; width: number; height: number } | null>(null)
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
      props.model.edges.map((edge) => ({
        id: edge.id,
        source: edge.from,
        target: edge.to,
        // What the line is — the step that waits for another — is said on the card it ends at.
        ariaLabel: `${edge.to} comes after ${edge.from}`,
        type: 'smoothstep',
        // The lines are what the plan is read along: drawn in the colour of quiet words,
        // which is seen on the board, and not in the colour of a border, which is not.
        style: { stroke: line, strokeWidth: 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: line },
      })),
    [props.model]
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
    <BoardContext.Provider value={drawn}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        minZoom={0.2}
        nodesDraggable={false}
        onNodeClick={(_event, node) => props.onOpen(node.id)}
        proOptions={{ hideAttribution: true }}
        aria-label="The plan of the pipeline"
      >
        <Background />
        {!fits && <Controls showInteractive={false} />}
        {nodes.length > mapped && <MiniMap pannable zoomable />}
      </ReactFlow>
    </BoardContext.Provider>
  )
}
