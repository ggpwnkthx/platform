import { Badge, Group, Text } from '@mantine/core'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { createContext, useContext } from 'react'
import type { WorkflowNode } from '../../workflow/model.ts'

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

/** What the board a card is drawn on lets it do: which way it runs, what is chosen, and what may be added. */
export interface BoardProps {
  /** The steps run downward, from what starts them to what they touch. */
  vertical: boolean
  /** The card whose details are open beside the board. */
  selected: string | null
  /** Adds a step after a card; nothing is added where it is left out. */
  onAdd: ((node: WorkflowNode) => void) | null
  /** Whether anything may be added after a card at all. */
  canAdd: ((node: WorkflowNode) => boolean) | null
}

/** What a card is drawn on: the board's own doings, which every card reads. */
export const Board = createContext<BoardProps>({
  vertical: false,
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
      <Handle
        type="target"
        position={board.vertical ? Position.Top : Position.Left}
        className="workflow-handle in"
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
        position={board.vertical ? Position.Bottom : Position.Right}
        className="workflow-handle out"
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

/**
 * The legend: what the marks and the lines of the map mean, and what the pointer does
 * there — in one row beside the map, where it lies over none of its cards. Where steps may
 * be added, it says what the button under a card does.
 */
export function WorkflowLegend({ add }: { add?: boolean }) {
  return (
    <div className="workflow-legend">
      <span>{marks.relation} table or view</span>
      <span>{marks.routine} function</span>
      <span>{marks.trigger} trigger</span>
      <span>{marks.job} scheduled job</span>
      <span className="workflow-legend-rule" />
      <span>
        <span className="workflow-legend-line recorded" /> known to PostgreSQL
      </span>
      <span>
        <span className="workflow-legend-line declared" /> added by hand
      </span>
      <span>
        <span className="workflow-legend-line parsed" /> read from code
      </span>
      <span className="workflow-legend-hint">
        Click a card for details. Drag a card to move it. Drag from the dot on a card’s edge to
        another card to connect them.
        {add ? ' The + under a card adds what may follow it.' : ''}
      </span>
    </div>
  )
}
