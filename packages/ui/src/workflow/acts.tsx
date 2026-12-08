import { Button } from '@mantine/core'
import type { ReactNode } from 'react'
import { propose } from '../change/change.ts'
import { DangerButton } from '../ui/controls.tsx'
import {
  jobActiveStatements,
  refreshStatements,
  runNowStatements,
  triggerStatements,
  unscheduleStatements,
} from './actions.ts'
import { type BuildContext, type BuildRequest, buildOf } from './build.ts'
import type { WorkflowNode } from './model.ts'

/**
 * What may be done to one thing of a workflow, as the buttons that show their statement
 * first. The same buttons are the actions of a step's details and the actions of the flow
 * that step starts, so that a flow is paused, run and switched off from its own head.
 */
export function actionsOf(
  node: WorkflowNode,
  context: BuildContext,
  onBuild: (request: BuildRequest) => void
): ReactNode[] {
  const doing: ReactNode[] = []
  const job = node.kind === 'job' ? Number(node.id.slice('job:'.length)) : null
  const command =
    node.kind === 'routine' && node.detail === 'procedure' ? `CALL ${node.name}` : null
  const schedule = buildOf('job')
  const paused = node.facts.includes('paused')
  if (node.kind === 'job' && job !== null)
    doing.push(
      <Button
        key="pause"
        variant="default"
        onClick={() =>
          propose({
            title: paused ? 'Resume the job' : 'Pause the job',
            statements: jobActiveStatements(job, paused),
          })
        }
      >
        {paused ? 'Resume' : 'Pause'}
      </Button>,
      <Button
        key="run"
        variant="default"
        onClick={() =>
          propose({
            title: 'Run the job’s command now',
            statements: runNowStatements(node.definition ?? ''),
          })
        }
      >
        Run now
      </Button>,
      <DangerButton
        key="unschedule"
        onClick={() =>
          propose({ title: 'Unschedule the job', statements: unscheduleStatements(job) })
        }
      >
        Unschedule
      </DangerButton>
    )
  if (command && node.can.run && schedule && schedule.may?.(context) !== false)
    doing.push(
      <Button
        key="schedule"
        variant="default"
        onClick={() =>
          onBuild({
            build: schedule,
            draft: { name: node.title, schedule: '17 3 * * *', command },
          })
        }
      >
        Schedule it
      </Button>
    )
  if (node.kind === 'trigger' && node.can.alter)
    doing.push(
      <Button
        key="enable"
        variant="default"
        onClick={() =>
          propose({
            title: node.status === 'enabled' ? 'Disable the trigger' : 'Enable the trigger',
            statements: triggerStatements(
              node.schema ?? 'public',
              node.facts[0]?.replace('on ', '') ?? '',
              node.title,
              node.status !== 'enabled'
            ),
            model: true,
          })
        }
      >
        {node.status === 'enabled' ? 'Disable' : 'Enable'}
      </Button>
    )
  if (node.kind === 'relation' && node.detail === 'materialized view' && node.can.alter)
    doing.push(
      <Button
        key="refresh"
        variant="default"
        onClick={() =>
          propose({
            title: 'Refresh the materialized view',
            statements: refreshStatements(node.schema ?? 'public', node.title),
            model: true,
          })
        }
      >
        Refresh
      </Button>
    )
  if (node.kind === 'relation' && !node.system && node.can.alter)
    doing.push(
      <Button
        key="trigger"
        variant="default"
        onClick={() => onBuild({ build: buildOf('trigger'), draft: { table: node.name } })}
      >
        Add a trigger
      </Button>,
      <Button
        key="publish"
        variant="default"
        onClick={() => onBuild({ build: buildOf('publication'), draft: { tables: [node.name] } })}
      >
        Add to a new publication
      </Button>
    )
  if (node.kind === 'routine' && node.can.alter)
    doing.push(
      <Button
        key="declare"
        variant="default"
        onClick={() => onBuild({ build: buildOf('declaration'), draft: { routine: node.name } })}
      >
        Link to something it uses
      </Button>
    )
  return doing
}
