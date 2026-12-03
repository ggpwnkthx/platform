import { Text } from '@mantine/core'
import {
  Background,
  BaseEdge,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { ChevronUp, Plus } from 'lucide-react'
import {
  type CSSProperties,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  card,
  type DiagramLayout,
  type DiagramModel,
  type DiagramPoint,
  type DiagramTable,
  neighboursOf,
  saysMore,
} from './diagram.ts'

/** A table of the diagram, as a card. */
export type TableNode = Node<{ table: DiagramTable }, 'table'>
/** The box a schema's cards are gathered in. */
export type GroupNode = Node<{ schema: string; elsewhere: boolean }, 'group'>
/** A key of the diagram, as a path along the route the layout gave it. */
export type KeyEdge = Edge<
  {
    points: DiagramPoint[]
    label: { text: string; x: number; y: number }
    cross: boolean
    /** The tables the key joins: they are in sight when either of them is. */
    from: string
    to: string
  },
  'key'
>

/**
 * The table the pointer is over, and the tables a key joins it to. The cards and the keys
 * read it themselves, rather than the diagram rebuilding them when it changes: a card that
 * is rebuilt is measured again, and the keys are taken from the drawing while it is.
 */
const focusOf = createContext<{ focus: string | null; near: Set<string> | null }>({
  focus: null,
  near: null,
})

/** The box of a schema: the cards of its tables are gathered in it. */
function SchemaBox({ data }: NodeProps<GroupNode>) {
  return (
    <div className={data.elsewhere ? 'diagram-schema elsewhere' : 'diagram-schema'}>
      <Text size="xs" fw={600} c="dimmed" className="diagram-schema-name">
        {data.schema}
      </Text>
    </div>
  )
}

/**
 * The card of a table: its head, and a row for each column the card draws. The rows are as
 * tall as the layout was told, and the handles on them are where the layout put the keys:
 * a key leaves by the column that holds it, and arrives at the column it points at.
 */
function TableCard({ data }: NodeProps<TableNode>) {
  const table = data.table
  const { focus, near } = useContext(focusOf)
  // A table that is not next to the one under the pointer is put out of the way.
  const away = !!near && !near.has(table.id) && table.id !== focus
  const classes = [
    'diagram-table',
    table.elsewhere ? 'elsewhere' : '',
    away ? 'away' : '',
    focus === table.id ? 'focus' : '',
    near?.has(table.id) ? 'near' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div
      className={classes}
      style={
        {
          '--diagram-head': `${table.head}px`,
          '--diagram-row': `${card.row}px`,
        } as CSSProperties
      }
      title={
        table.elsewhere
          ? `${table.name} is in another schema: the key reaches across the boundary to it.`
          : `${table.title}: click to ${table.folded ? 'show' : 'fold'} its columns, double-click to open it.`
      }
    >
      <div className="diagram-table-head">
        <Text fw={600} size="sm" truncate className="diagram-table-title">
          {table.title}
        </Text>
        {saysMore(table.name, table.title) && (
          <Text size="xs" c="dimmed" truncate className="diagram-table-name">
            {table.name}
          </Text>
        )}
      </div>
      {table.columns.map((column) => (
        <div
          className={`diagram-table-row${column.key ? ' key' : ''}${column.pointed ? ' pointed' : ''}`}
          key={column.name}
        >
          <Text
            size="sm"
            ff="monospace"
            truncate
            className="diagram-column-name"
            title={column.name}
          >
            {column.name}
          </Text>
          <Text
            size="xs"
            ff="monospace"
            c="dimmed"
            truncate
            className="diagram-column-type"
            title={column.type}
          >
            {column.type}
          </Text>
          {column.pointed && (
            <Handle
              type="target"
              position={Position.Left}
              id={`in::${column.name}`}
              style={{ top: column.y }}
              className="diagram-handle in"
            />
          )}
          {column.key && (
            <Handle
              type="source"
              position={Position.Right}
              id={`out::${column.name}`}
              style={{ top: column.y }}
              className="diagram-handle out"
            />
          )}
        </div>
      ))}
      {/* A card that folds says so in its last row, and that row is where the fold is. */}
      {table.foldable && (
        <div className="diagram-table-more">
          {table.hidden > 0 ? <Plus size={12} /> : <ChevronUp size={12} />}
          <Text size="xs" c="dimmed" truncate>
            {table.hidden > 0 ? `${table.hidden} more columns` : 'fewer columns'}
          </Text>
        </div>
      )}
      {/* A table of another schema is drawn without its columns: a key reaches it at its middle. */}
      {table.columns.length === 0 && (
        <>
          <Handle
            type="target"
            position={Position.Left}
            id="in"
            style={{ top: table.height / 2 }}
            className="diagram-handle in"
          />
          <Handle
            type="source"
            position={Position.Right}
            id="out"
            style={{ top: table.height / 2 }}
            className="diagram-handle out"
          />
        </>
      )}
    </div>
  )
}

/** A key of the diagram: the route the layout gave it, and its label on the route. */
function KeyPath({ id, data, markerEnd }: EdgeProps<KeyEdge>) {
  const route = data
  const { focus, near } = useContext(focusOf)
  if (!route) return null
  // A key is in sight when either of the tables it joins is.
  const away =
    !!near &&
    !near.has(route.from) &&
    !near.has(route.to) &&
    route.from !== focus &&
    route.to !== focus
  const path = route.points.map((point, at) => `${at ? 'L' : 'M'}${point.x} ${point.y}`).join(' ')
  const classes = ['diagram-edge', route.cross ? 'cross' : '', focus && !away ? 'near' : '']
    .filter(Boolean)
    .join(' ')
  return (
    <>
      {/* The key is drawn twice: once in the ground of the board, and once in the accent of
          the page, so that it is read against whatever it runs over. */}
      <path
        className={`diagram-edge-casing${route.cross ? ' cross' : ''}`}
        d={path}
        style={{ opacity: away ? 0.18 : 1 }}
      />
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{ opacity: away ? 0.18 : 1 }}
        className={classes}
        label={route.label.text}
        labelX={route.label.x}
        labelY={route.label.y}
        labelShowBg={route.label.text !== ''}
        labelBgPadding={[3, 7]}
        labelBgBorderRadius={5}
        labelStyle={{ fontSize: 12, fontWeight: 500 }}
        labelBgStyle={{
          fill: 'var(--mantine-color-body)',
          stroke: 'var(--platform-border)',
          strokeWidth: 1,
        }}
      />
    </>
  )
}

const nodeTypes = { table: TableCard, group: SchemaBox }
const edgeTypes = { key: KeyPath }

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
