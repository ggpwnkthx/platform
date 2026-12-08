import { Badge, Group, Text } from '@mantine/core'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Link2,
  type LucideIcon,
  Plus,
  SquareFunction,
  Table2,
  Zap,
} from 'lucide-react'
import { createContext, useContext } from 'react'
import { linesOf } from '../../workflow/layout.ts'
import type { WorkflowModel, WorkflowNode } from '../../workflow/model.ts'

/**
 * A node of the workflow, as a card: the node, why it is in the flow drawn, and whether it
 * is what starts that flow.
 */
export type WorkflowFlowNode = Node<
  { node: WorkflowNode; reason?: string; start?: boolean },
  'workflow'
>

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

/**
 * The mark of each kind of thing, before its name: on a card, in the lists beside the board,
 * and on what the builder offers to make, which is named as the builder names it.
 */
const icons: Record<string, LucideIcon> = {
  relation: Table2,
  view: Table2,
  routine: SquareFunction,
  trigger: Zap,
  'event trigger': Zap,
  job: Clock,
  publication: ArrowUpRight,
  subscription: ArrowDownRight,
  declaration: Link2,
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

/**
 * The mark of a kind of thing, in the colour of its kind. It is a picture beside a name, and
 * says nothing of its own to one who cannot see it.
 */
export function Mark({ kind }: { kind: string }) {
  const Icon = icons[kind] ?? Link2
  return (
    <span className="workflow-mark" data-kind={kind} aria-hidden>
      <Icon size={14} />
    </span>
  )
}

/**
 * The card of a node: its kind, its name, why it is in the flow, and the few facts that
 * change a decision. The flow is read from left to right, so a card is led to at its left
 * edge and leads on from its right, where the button that adds what may follow it stands.
 * The card that starts the flow is marked as that: it is the "when" of the sentence.
 */
export function WorkflowCard({ data }: NodeProps<WorkflowFlowNode>) {
  const { node } = data
  const { focus, near } = useContext(Focus)
  const board = useContext(Board)
  const away = !!near && !near.has(node.id)
  const classes = [
    'workflow-card',
    data.start ? 'start' : '',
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
        position={Position.Left}
        className="workflow-handle"
        isConnectable={false}
      />
      <Group gap={6} wrap="nowrap" className="workflow-card-head">
        <Mark kind={node.kind} />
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
      {linesOf(node, data.reason).map((line) => (
        <Text
          key={line}
          size="xs"
          truncate
          className={line === data.reason ? 'workflow-card-reason' : 'workflow-card-fact'}
          title={line}
        >
          {line}
        </Text>
      ))}
      <Handle
        type="source"
        position={Position.Right}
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
          <Plus size={12} aria-hidden />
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
          <span key={kind} className="workflow-legend-kind">
            <Mark kind={kind} /> {name}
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
        {add ? ' The + at a card’s edge adds what may follow it.' : ''}
      </span>
    </div>
  )
}
