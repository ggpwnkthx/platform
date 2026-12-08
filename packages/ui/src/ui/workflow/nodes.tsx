import { Badge, Group, Text } from '@mantine/core'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { createContext, useContext } from 'react'
import type { WorkflowModel, WorkflowNode } from '../../workflow/model.ts'

/** A node of the workflow, as a card. */
export type WorkflowFlowNode = Node<{ node: WorkflowNode }, 'workflow'>

/**
 * The node the pointer is over, and the nodes it touches. The cards read it themselves,
 * rather than the graph rebuilding them when it changes.
 */
export const Focus = createContext<{ focus: string | null; near: Set<string> | null }>({
  focus: null,
  near: null,
})

/** What the board a card is drawn on lets it do: what is chosen, and what may be added. */
export interface BoardProps {
  /** The card whose details are open beside the board. */
  selected: string | null
  /** Adds a step after a card; nothing is added where it is left out. */
  onAdd: ((node: WorkflowNode) => void) | null
  /** Whether anything may be added after a card at all. */
  canAdd: ((node: WorkflowNode) => boolean) | null
}

/** What a card is drawn on: the board's own doings, which every card reads. */
export const Board = createContext<BoardProps>({
  selected: null,
  onAdd: null,
  canAdd: null,
})

/** The marks that say what kind of thing a card is, before its name. */
export const marks: Record<string, string> = {
  relation: '▦',
  routine: 'ƒ',
  trigger: '⚡',
  publication: '↗',
  subscription: '↘',
  'event trigger': '⚡',
  job: '◷',
}

/** What each kind of thing is called in the legend, and the order they are said in. */
const kinds: [string, string][] = [
  ['relation', 'table or view'],
  ['routine', 'function'],
  ['trigger', 'trigger'],
  ['event trigger', 'event trigger'],
  ['job', 'scheduled job'],
  ['publication', 'publication'],
  ['subscription', 'subscription'],
]

/** The mark of a kind of node, for the lists beside the board. */
export const Mark = ({ kind }: { kind: string }) => (
  <Text span size="sm" aria-hidden>
    {marks[kind] ?? '•'}
  </Text>
)

/** The card of a node: its kind, its name, and the few facts that change a decision. */
export function WorkflowCard({ data }: NodeProps<WorkflowFlowNode>) {
  const { node } = data
  const { focus, near } = useContext(Focus)
  const board = useContext(Board)
  const away = !!near && !near.has(node.id)
  const classes = [
    'workflow-card',
    node.system ? 'system' : '',
    away ? 'away' : '',
    focus === node.id ? 'focus' : '',
    board.selected === node.id ? 'chosen' : '',
    near?.has(node.id) ? 'near' : '',
    node.status === 'failed' ? 'failed' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const add = board.onAdd
  return (
    <div className={classes} title={`${node.detail} ${node.name}`}>
      {/* The lines end at these, which are drawn by the theme and not seen. */}
      <Handle
        type="target"
        position={Position.Top}
        className="workflow-handle"
        isConnectable={false}
      />
      <Group gap={6} wrap="nowrap" className="workflow-card-head">
        <Text span size="sm" aria-hidden>
          {marks[node.kind] ?? '•'}
        </Text>
        <Text fw={600} size="sm" truncate title={node.name}>
          {node.title}
        </Text>
        {node.opaque && (
          <Badge
            size="xs"
            variant="light"
            color="gray"
            title="It builds its SQL when it runs, so what it uses cannot be read from its code."
          >
            dynamic
          </Badge>
        )}
      </Group>
      <Text size="xs" c="dimmed" truncate className="workflow-card-detail">
        {node.detail}
        {node.schema && node.schema !== 'public' ? ` · ${node.schema}` : ''}
        {node.status ? ` · ${node.status}` : ''}
      </Text>
      {node.facts.slice(0, 3).map((fact) => (
        <Text key={fact} size="xs" truncate className="workflow-card-fact" title={fact}>
          {fact}
        </Text>
      ))}
      <Handle
        type="source"
        position={Position.Bottom}
        className="workflow-handle"
        isConnectable={false}
      />
      {add && board.canAdd?.(node) && (
        <button
          type="button"
          className="workflow-add nodrag"
          aria-label={`Add a step after ${node.title}`}
          title={`Add a step after ${node.title}`}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            add(node)
          }}
        >
          +
        </button>
      )}
    </div>
  )
}

export const nodeTypes = { workflow: WorkflowCard }

/** How a line of the graph is drawn, by how it came to be known. */
export const dashOf = { recorded: undefined, declared: '2 4', parsed: '6 4' } as const

/** What each kind of line is, in the legend, and the order they are said in. */
const sources: [keyof typeof dashOf, string][] = [
  ['recorded', 'known to PostgreSQL'],
  ['declared', 'added by hand'],
  ['parsed', 'read from code'],
]

/**
 * The legend of a drawing: what the marks and the lines in it mean, and what the pointer
 * does — in one row under the steps, where it lies over none of the cards. It says only
 * what the drawing holds: a flow of triggers and functions, joined by what PostgreSQL
 * records, has two marks and one line to explain and not seven.
 */
export function WorkflowLegend({ model, add }: { model: WorkflowModel; add?: boolean }) {
  const drawn = new Set(model.nodes.map((node) => node.kind))
  const known = new Set(model.edges.map((edge) => edge.source))
  return (
    <div className="workflow-legend">
      {kinds
        .filter(([kind]) => drawn.has(kind as WorkflowNode['kind']))
        .map(([kind, name]) => (
          <span key={kind}>
            {marks[kind]} {name}
          </span>
        ))}
      {sources.some(([source]) => known.has(source)) && <span className="workflow-legend-rule" />}
      {sources
        .filter(([source]) => known.has(source))
        .map(([source, name]) => (
          <span key={source}>
            <span className={`workflow-legend-line ${source}`} /> {name}
          </span>
        ))}
      <span className="workflow-legend-hint">
        Click a card for its details.
        {add ? ' The + under a card adds what may follow it.' : ''}
      </span>
    </div>
  )
}
