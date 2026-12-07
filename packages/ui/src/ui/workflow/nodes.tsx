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

/** The marks that say what kind of thing a card is, before its name. */
const marks: Record<string, string> = {
  relation: '▦',
  routine: 'ƒ',
  trigger: '⚡',
  publication: '↗',
  subscription: '↘',
  'event trigger': '⚡',
  job: '◷',
}

/** The card of a node: its kind, its name, and the few facts that change a decision. */
export function WorkflowCard({ data }: NodeProps<WorkflowFlowNode>) {
  const { node } = data
  const { focus, near } = useContext(Focus)
  const away = !!near && !near.has(node.id)
  const classes = [
    'workflow-card',
    node.system ? 'system' : '',
    away ? 'away' : '',
    focus === node.id ? 'focus' : '',
    near?.has(node.id) ? 'near' : '',
    node.status === 'failed' ? 'failed' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div className={classes} title={`${node.detail} ${node.name}`}>
      <Handle type="target" position={Position.Left} className="workflow-handle in" />
      <Group gap={6} wrap="nowrap" className="workflow-card-head">
        <Text span size="sm" aria-hidden>
          {marks[node.kind] ?? '•'}
        </Text>
        <Text fw={600} size="sm" truncate title={node.name}>
          {node.title}
        </Text>
        {node.opaque && (
          <Badge size="xs" variant="light" color="gray" title="Its body hides what it touches.">
            opaque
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
      <Handle type="source" position={Position.Right} className="workflow-handle out" />
    </div>
  )
}

export const nodeTypes = { workflow: WorkflowCard }

/** How a line of the graph is drawn, by how it came to be known. */
export const dashOf = { recorded: undefined, declared: '2 4', parsed: '6 4' } as const

/**
 * The legend: what the marks and the lines of the graph mean, and what the pointer does
 * there — said on the graph, where it is asked.
 */
export function WorkflowLegend() {
  return (
    <div className="diagram-legend workflow-legend">
      <div className="diagram-legend-row">
        <span>{marks.relation} table or view</span>
        <span>{marks.routine} routine</span>
        <span>{marks.trigger} trigger</span>
        <span>{marks.job} job</span>
      </div>
      <div className="diagram-legend-row">
        <span className="workflow-legend-line recorded" />
        recorded by PostgreSQL
      </div>
      <div className="diagram-legend-row">
        <span className="workflow-legend-line declared" />
        declared by a person
      </div>
      <div className="diagram-legend-row">
        <span className="workflow-legend-line parsed" />
        read from a routine’s body
      </div>
      <div className="workflow-legend-hint">
        Click a card to open it. Drag it to move it. Drag from the dot on its right to another card
        to connect the two.
      </div>
    </div>
  )
}
