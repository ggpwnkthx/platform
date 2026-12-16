import { Badge, Group, Text } from '@mantine/core'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { Cpu, GitBranch, Play, Plus, Workflow, type LucideIcon } from 'lucide-react'
import { createContext, useContext } from 'react'
import { linesOf, type PlanModel, type StepNode } from '../../pipeline/model.ts'

/**
 * A step of a plan, as a card: what the step is called, which handler does it, why it is in
 * the plan, what it is given, and what the chosen run says of it.
 */
export type StepFlowNode = Node<{ node: StepNode }, 'step'>

/** What the board a card is drawn on lets it do: what is chosen, and what may be added. */
export interface BoardProps {
  /** The card whose details are open beside the board. */
  selected: string | null
  /** Adds a step after a card; nothing is added where it is left out. */
  onAdd: ((node: StepNode) => void) | null
  /** Whether anything may be added after a card at all. */
  canAdd: ((node: StepNode) => boolean) | null
}

/** What a card is drawn on: the board's own doings, which every card reads. */
export const Board = createContext<BoardProps>({
  selected: null,
  onAdd: null,
  canAdd: null,
})

/** The mark of each kind of thing, before its name: on a card and in the lists beside it. */
const icons: Record<string, LucideIcon> = {
  pipeline: Workflow,
  step: GitBranch,
  handler: Cpu,
  run: Play,
}

/**
 * The mark of a kind of thing, in the colour of its kind. It is a picture beside a name, and
 * says nothing of its own to one who cannot see it.
 */
export function Mark({ kind }: { kind: string }) {
  const Icon = icons[kind] ?? GitBranch
  return (
    <span className="workflow-mark" data-kind={kind} aria-hidden>
      <Icon size={14} />
    </span>
  )
}

/** The colour of a job's state: a dead job in red, a done one in teal, the rest as they are. */
export const stateColor = (state: string | null) =>
  state === 'dead' ? 'red' : state === 'done' ? 'teal' : state === 'claimed' ? 'blue' : undefined

/**
 * The card of a step: its name, the handler that does it, why it is in the plan, what it is
 * given, and what the chosen run says of it. The plan is read from left to right, so a card
 * is led to at its left edge and leads on from its right, where the button that adds a step
 * after it stands. The step that starts the run is marked as that: it is the "when" of the
 * sentence the plan is read as.
 */
export function StepCard({ data }: NodeProps<StepFlowNode>) {
  const { node } = data
  const board = useContext(Board)
  const state = node.job?.state ?? null
  const classes = [
    'workflow-card',
    node.starts ? 'start' : '',
    board.selected === node.id ? 'chosen' : '',
    state === 'dead' ? 'failed' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const add = board.onAdd
  return (
    <div className={classes} title={`step ${node.step.name} · ${node.step.handler}`}>
      {/* The lines end at these, which are drawn by the theme and not seen. */}
      <Handle
        type="target"
        position={Position.Left}
        className="workflow-handle"
        isConnectable={false}
      />
      <Group gap={6} wrap="nowrap" className="workflow-card-head">
        <Mark kind="step" />
        <Text fw={600} size="sm" truncate title={node.step.name}>
          {node.step.name}
        </Text>
        {state && (
          <Badge size="xs" variant="light" color={stateColor(state)}>
            {state}
          </Badge>
        )}
      </Group>
      <Text size="xs" c="dimmed" truncate className="workflow-card-detail">
        {node.step.handler}
      </Text>
      {linesOf(node).map((line) => (
        <Text key={line} size="xs" truncate className="workflow-card-fact" title={line}>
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
          aria-label={`Add a step after ${node.step.name}`}
          title={`Add a step after ${node.step.name}`}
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

export const nodeTypes = { step: StepCard }

/**
 * The legend of a plan: what the marks and the states in it mean, and what the pointer does
 * — in one row under the steps, where it lies over none of the cards. It says only what the
 * drawing holds: a plan with no run chosen has no states to explain.
 */
export function PlanLegend({ model, add }: { model: PlanModel; add?: boolean }) {
  const states = new Set(model.nodes.map((node) => node.job?.state).filter(Boolean))
  return (
    <div className="workflow-legend">
      <span className="workflow-legend-kind">
        <Mark kind="step" /> step
      </span>
      {states.size > 0 && <span className="workflow-legend-rule" />}
      {[...states].map((state) => (
        <span key={state}>
          <Badge size="xs" variant="light" color={stateColor(state ?? null)}>
            {state}
          </Badge>
        </span>
      ))}
      <span className="workflow-legend-hint">
        Click a step for its details.
        {add ? ' The + at a step’s edge adds a step after it.' : ''}
      </span>
    </div>
  )
}
