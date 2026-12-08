import type { BuildContext, BuildRequest } from './build.ts'
import { buildOf } from './build.ts'
import type { WorkflowModel } from './model.ts'

/**
 * What is not wired yet: the routines nothing runs, nothing fires and nothing is known of.
 * The graph shows what is there; this says what a workflow is short of, and offers the form
 * that would make it — so that building is a matter of answering, and not of remembering
 * what a workflow ought to hold.
 */

/** One thing a workflow is short of, and the build that would make it. */
export interface Gap {
  id: string
  /** The node it is short of: where the page offers it. */
  node: string
  /** What is missing, in words. */
  title: string
  /** Why it is offered: what the graph shows, and what it does not. */
  why: string
  request: BuildRequest
}

/** How many are offered at once: enough to work from, and few enough to read. */
const most = 12

/**
 * The gaps of a workflow: a procedure no job runs, a trigger function no trigger calls, a
 * routine nothing is known to touch. Each is offered only where the reader may make it, and
 * what is run or fired comes before what is only said.
 */
export function gapsOf(context: BuildContext, model: WorkflowModel): Gap[] {
  const { signed, scheduler } = context
  const unscheduled: Gap[] = []
  const unfired: Gap[] = []
  const undeclared: Gap[] = []
  const commands = scheduler.jobs.map((job) => job.command.toLowerCase())
  const fired = new Set(model.edges.filter((edge) => edge.kind === 'calls').map((edge) => edge.to))
  const touched = new Set(model.edges.flatMap((edge) => [edge.from, edge.to]))
  for (const routine of signed.catalog.routines) {
    if (!routine.can_execute) continue
    const id = `routine:${routine.schema}.${routine.name}`
    if (
      routine.kind === 'procedure' &&
      !commands.some((command) => command.includes(`call ${routine.signature.toLowerCase()}`))
    )
      unscheduled.push({
        id: `job:${routine.signature}`,
        node: id,
        title: `Schedule ${routine.name}`,
        why: 'A procedure that no scheduled job runs.',
        request: {
          build: buildOf('job'),
          draft: {
            name: routine.name,
            schedule: '17 3 * * *',
            command: `CALL ${routine.signature}`,
          },
        },
      })
    if (routine.returns === 'trigger' && !fired.has(id))
      unfired.push({
        id: `trigger:${routine.signature}`,
        node: id,
        title: `Attach ${routine.name} to a table`,
        why: 'A trigger function that no trigger uses.',
        request: { build: buildOf('trigger'), draft: { function: routine.signature } },
      })
    if (!touched.has(id) && !model.nodes.find((node) => node.id === id)?.opaque)
      undeclared.push({
        id: `declaration:${routine.signature}`,
        node: id,
        title: `Link ${routine.name} to what it uses`,
        why: 'Nothing is known about what it reads, writes or calls.',
        request: { build: buildOf('declaration'), draft: { routine: routine.signature } },
      })
  }
  return [...unscheduled, ...unfired, ...undeclared]
    .filter((gap) => gap.request.build?.may?.(context) !== false)
    .slice(0, most)
}
