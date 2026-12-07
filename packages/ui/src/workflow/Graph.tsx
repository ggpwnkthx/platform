import { Group, Select, Switch, Text, TextInput } from '@mantine/core'
import {
  Background,
  type Connection,
  Controls,
  type Edge,
  MarkerType,
  MiniMap,
  type NodeChangeset,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  useViewportStore,
} from '@xyflow/react'
import type { WorkflowLayoutRow } from '@platform/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { propose } from '../change/change.ts'
import { AskName } from '../ui/AskName.tsx'
import { control, DangerButton, ToolButton } from '../ui/controls.tsx'
import { DiagramArea } from '../ui/Frame.tsx'
import {
  dashOf,
  Focus,
  nodeTypes,
  type WorkflowFlowNode,
  WorkflowLegend,
} from '../ui/workflow/nodes.tsx'
import { deleteLayoutStatements, saveLayoutStatements, updateLayoutStatements } from './actions.ts'
import type { WorkflowLayout } from './layout.ts'
import { neighboursOf, type WorkflowModel } from './model.ts'

/**
 * How the view is fitted to the graph: the whole of it where a card can still be read, and
 * from its start, at the least a card can be read at, where it cannot. A graph too big for
 * the page is panned over, with the map beside it, or narrowed by a name.
 */
const fitOptions = { padding: 0.05, minZoom: 0.75, maxZoom: 1, duration: 0 } as const
/** The room left around a graph that starts at the corner of the board. */
const margin = 24

interface GraphProps {
  model: WorkflowModel
  layout: WorkflowLayout
  focus: string | null
  onFocus: (id: string | null) => void
  onOpen: (id: string) => void
  onWire: (connection: Connection) => void
  onMoved: (positions: Record<string, { x: number; y: number }>) => void
}

/** The graph itself: drawn by React Flow from where ELK, or a saved layout, put the nodes. */
export function Graph(props: GraphProps) {
  return (
    <DiagramArea beneath>
      <ReactFlowProvider>
        <Flow {...props} />
      </ReactFlowProvider>
    </DiagramArea>
  )
}

function Flow(props: GraphProps) {
  const { fitView, setViewport } = useReactFlow()
  const width = useViewportStore((store) => store.width)
  const height = useViewportStore((store) => store.height)
  const ready = useNodesInitialized()
  // A card that is no longer drawn — the pointer was on it when a name narrowed the graph —
  // keeps nothing in sight, and puts nothing out of the way.
  const focus = props.model.nodes.some((node) => node.id === props.focus) ? props.focus : null
  const near = useMemo(
    () => (focus ? neighboursOf(props.model, focus) : null),
    [props.model, focus]
  )
  const made = useMemo<WorkflowFlowNode[]>(
    () =>
      props.model.nodes.map((node) => ({
        id: node.id,
        type: 'workflow' as const,
        position: props.layout.nodes[node.id] ?? { x: 0, y: 0 },
        data: { node },
      })),
    [props.model, props.layout]
  )
  // The cards are the reader's to move: where they leave them is what a saved layout keeps.
  const [nodes, setNodes] = useState(made)
  // Which drawing the cards on the board are of: they are measured and moved after, so the
  // cards themselves do not say.
  const [board, setBoard] = useState(made)
  useEffect(() => {
    setNodes(made)
    setBoard(made)
  }, [made])
  // The view is fitted once to each thing drawn — a search, a layout chosen — when its cards
  // are the ones on the board, and not again when one of them is moved.
  const fitted = useRef<WorkflowFlowNode[] | null>(null)
  useEffect(() => {
    if (!ready || board !== made || fitted.current === made) return
    fitted.current = made
    const whole = Math.min(
      width / (props.layout.width + 2 * margin),
      height / (props.layout.height + 2 * margin)
    )
    if (whole >= fitOptions.minZoom) void fitView(fitOptions)
    else void setViewport({ x: margin, y: margin, zoom: fitOptions.minZoom })
  }, [ready, board, made, fitView, setViewport, width, height, props.layout])
  const onNodesChange = (changes: NodeChangeset<WorkflowFlowNode>) =>
    setNodes((current) => changes.applyTo(current))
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
  return (
    <Focus.Provider value={{ focus, near }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        minZoom={0.2}
        onNodesChange={onNodesChange}
        onNodeDragStop={() =>
          props.onMoved(Object.fromEntries(nodes.map((one) => [one.id, one.position])))
        }
        onConnect={props.onWire}
        onNodeClick={(_event, node) => props.onOpen(node.id)}
        onNodeMouseEnter={(_event, node) => props.onFocus(node.id)}
        onNodeMouseLeave={() => props.onFocus(null)}
        proOptions={{ hideAttribution: true }}
        aria-label="Workflow graph"
      >
        <Background />
        <Panel position="top-right">
          <WorkflowLegend />
        </Panel>
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </Focus.Provider>
  )
}

/**
 * The bar over the graph: what is drawn of the workflow, and the layout it is drawn in. A
 * name draws what is named so and what it touches; the switch draws what touches nothing
 * too. The layouts are the ways the graph is drawn, saved under a name and shared.
 */
export function GraphBar(props: {
  query: string
  onQuery: (query: string) => void
  all: boolean
  onAll: (all: boolean) => void
  /** How many nodes are drawn, of how many there are, and how many of those touch nothing. */
  shown: number
  total: number
  unwired: number
  layouts: WorkflowLayoutRow[]
  chosen: string | null
  positions: Record<string, { x: number; y: number }>
  onChoose: (id: string | null) => void
}) {
  const saved = props.layouts.find((layout) => layout.id === props.chosen)
  const definition = { nodes: props.positions }
  return (
    <Group gap="sm" mb="sm" justify="space-between">
      <Group gap="sm">
        <TextInput
          aria-label="Find in the graph"
          placeholder="Find a table, routine, trigger…"
          {...control}
          w={260}
          value={props.query}
          onChange={(event) => props.onQuery(event.currentTarget.value)}
        />
        {props.unwired > 0 && (
          <Switch
            {...control}
            label={`Show the ${props.unwired} that touch nothing`}
            checked={props.all}
            disabled={!!props.query.trim()}
            onChange={(event) => props.onAll(event.currentTarget.checked)}
          />
        )}
        <Text size="xs" c="dimmed" role="status">
          {props.shown} of {props.total} shown
        </Text>
      </Group>
      <Group gap="xs">
        <Select
          aria-label="Layout"
          placeholder="Automatic layout"
          clearable
          {...control}
          w={200}
          value={props.chosen}
          data={props.layouts.map((layout) => ({
            value: layout.id,
            label: layout.shared_with ? `${layout.name} · ${layout.shared_with}` : layout.name,
          }))}
          onChange={(id) => props.onChoose(id ?? null)}
        />
        {saved && (
          <>
            <ToolButton
              onClick={() =>
                propose({
                  title: 'Save over the layout',
                  statements: updateLayoutStatements(saved.id, saved.version, definition),
                })
              }
            >
              Update {saved.name}
            </ToolButton>
            <DangerButton
              {...control}
              onClick={() =>
                propose({
                  title: 'Take the layout away',
                  statements: deleteLayoutStatements(saved.id, saved.version),
                })
              }
            >
              Drop {saved.name}
            </DangerButton>
          </>
        )}
        <AskName
          label="Save layout as…"
          field="Save this drawing as"
          onName={(name) =>
            propose({
              title: 'Save the layout',
              statements: saveLayoutStatements(name, null, definition),
            })
          }
        />
      </Group>
    </Group>
  )
}
