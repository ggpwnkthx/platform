/** What the diagram's own parts draw: the cards of its tables, the boxes of its schemas, and its keys. */
import { Text } from '@mantine/core'
import {
  BaseEdge,
  Handle,
  Position,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { ChevronUp, Plus } from 'lucide-react'
import { createContext, useContext, type CSSProperties } from 'react'
import type { DiagramPoint } from './layout.ts'
import { card, type DiagramTable, saysMore } from './model.ts'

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
export const focusOf = createContext<{ focus: string | null; near: Set<string> | null }>({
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
        labelStyle={{ fontSize: 'var(--platform-text-fine)', fontWeight: 500 }}
        labelBgStyle={{
          fill: 'var(--mantine-color-body)',
          stroke: 'var(--platform-border)',
          strokeWidth: 1,
        }}
      />
    </>
  )
}

export const nodeTypes = { table: TableCard, group: SchemaBox }
export const edgeTypes = { key: KeyPath }
