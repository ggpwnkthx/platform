import { Button, Group, Menu } from '@mantine/core'
import { propose } from '../change/change.ts'
import {
  jobActiveStatements,
  refreshStatements,
  runNowStatements,
  triggerStatements,
  unscheduleStatements,
} from './actions.ts'
import { type BuildContext, type BuildRequest, buildOf } from './build.ts'
import type { WorkflowNode } from './model.ts'

/** One thing that may be done to a thing of a workflow: what it says, and what it does. */
export interface Doing {
  label: string
  /** It takes something away. */
  danger?: boolean
  do: () => void
}

/**
 * What may be done to one thing of a workflow, as what each of them does. Each shows its
 * statement before it runs. The first of them is the one to do with it every day — pausing
 * a job, switching a trigger off — and the rest are under More.
 */
export function actionsOf(
  node: WorkflowNode,
  context: BuildContext,
  onBuild: (request: BuildRequest) => void
): Doing[] {
  const doing: Doing[] = []
  const job = node.kind === 'job' ? Number(node.id.slice('job:'.length)) : null
  const command =
    node.kind === 'routine' && node.detail === 'procedure' ? `CALL ${node.name}` : null
  const schedule = buildOf('job')
  const paused = node.facts.includes('paused')
  if (node.kind === 'job' && job !== null)
    doing.push(
      {
        label: paused ? 'Resume' : 'Pause',
        do: () =>
          propose({
            title: paused ? 'Resume the job' : 'Pause the job',
            statements: jobActiveStatements(job, paused),
          }),
      },
      {
        label: 'Run now',
        do: () =>
          propose({
            title: 'Run the job’s command now',
            statements: runNowStatements(node.definition ?? ''),
          }),
      },
      {
        label: 'Unschedule',
        danger: true,
        do: () => propose({ title: 'Unschedule the job', statements: unscheduleStatements(job) }),
      }
    )
  if (command && node.can.run && schedule && schedule.may?.(context) !== false)
    doing.push({
      label: 'Schedule it',
      do: () =>
        onBuild({
          build: schedule,
          draft: { name: node.title, schedule: '17 3 * * *', command },
        }),
    })
  if (node.kind === 'trigger' && node.can.alter)
    doing.push({
      label: node.status === 'enabled' ? 'Disable' : 'Enable',
      do: () =>
        propose({
          title: node.status === 'enabled' ? 'Disable the trigger' : 'Enable the trigger',
          statements: triggerStatements(
            node.schema ?? 'public',
            node.facts[0]?.replace('on ', '') ?? '',
            node.title,
            node.status !== 'enabled'
          ),
          model: true,
        }),
    })
  if (node.kind === 'relation' && node.detail === 'materialized view' && node.can.alter)
    doing.push({
      label: 'Refresh',
      do: () =>
        propose({
          title: 'Refresh the materialized view',
          statements: refreshStatements(node.schema ?? 'public', node.title),
          model: true,
        }),
    })
  if (node.kind === 'relation' && !node.system && node.can.alter)
    doing.push(
      {
        label: 'Add a trigger',
        do: () => onBuild({ build: buildOf('trigger'), draft: { table: node.name } }),
      },
      {
        label: 'Add to a new publication',
        do: () => onBuild({ build: buildOf('publication'), draft: { tables: [node.name] } }),
      }
    )
  if (node.kind === 'routine' && node.can.alter)
    doing.push({
      label: 'Link to something it uses',
      do: () => onBuild({ build: buildOf('declaration'), draft: { routine: node.name } }),
    })
  return doing
}

/**
 * What may be done to one thing, as its buttons: the first of them, and the rest under
 * More. The same buttons are the actions of a step's details and the actions of the flow
 * that step starts, so that a flow is paused, run and switched off from its own head.
 */
export function Actions({ doing }: { doing: Doing[] }) {
  const [first, ...rest] = doing
  if (!first) return null
  return (
    <Group gap="xs">
      <Button variant="default" onClick={first.do}>
        {first.label}
      </Button>
      {rest.length > 0 && (
        <Menu position="bottom-end">
          <Menu.Target>
            <Button variant="default">More</Button>
          </Menu.Target>
          <Menu.Dropdown>
            {rest.map((one) => (
              <Menu.Item key={one.label} color={one.danger ? 'red' : undefined} onClick={one.do}>
                {one.label}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      )}
    </Group>
  )
}
