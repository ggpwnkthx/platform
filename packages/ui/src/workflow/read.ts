import {
  declaredEdges as readDeclared,
  eventTriggers as readEventTriggers,
  foreignTables as readForeignTables,
  publications as readPublications,
  recordedEdges as readRecorded,
  scheduler as readScheduler,
  subscriptions as readSubscriptions,
  type Scheduler,
} from '@platform/core'
import type { Scanned } from '@platform/core/workflow'
import { useEffect, useMemo, useState } from 'react'
import { useRead } from '../app/read.ts'
import { type Signed, useSession } from '../session/session.ts'
import { type BuildContext, mayAdjust } from './build.ts'
import { type Gap, gapsOf } from './gaps.ts'
import { type Flow, flowsOf, type WorkflowModel, workflowOf } from './model.ts'

/**
 * The workflow of the database, as the pages that show it read it: what PostgreSQL holds,
 * the bodies read for what they touch, the flows that makes, and — for those who may make
 * anything — what the workflow is short of. The workflow page draws the flows; the
 * administration lists what is short.
 */

/** No body read yet: what the model is first made with, to find the bodies there are to read. */
const unread = new Map<string, Scanned>()

/** The scheduler of a page that has read nothing yet: none, and nothing to schedule. */
const none: Scheduler = { installed: false, readable: false, refused: null, jobs: [], runs: [] }

/** The workflow as a page has it. */
export interface Workflow {
  /** What was read of the database; nothing until the reads are in. */
  data: Awaited<ReturnType<typeof readWorkflow>> | undefined
  /** The nodes and the edges; nothing until the bodies are read. */
  model: WorkflowModel | null
  /** What starts by itself, and then each routine nothing starts. */
  flows: Flow[]
  /** Who is reading, and what the scheduler is: what the builds ask. */
  context: BuildContext
  /** Whether the reader may make or change anything of the workflow. */
  adjust: boolean
  /** What the workflow is short of, for those who may make it. */
  gaps: Gap[]
  /** The reads are not all in yet. */
  pending: boolean
}

/** Everything the workflow is drawn from, as PostgreSQL holds it. */
const readWorkflow = async (signed: Signed) => ({
  recorded: await readRecorded(signed.db),
  declared: await readDeclared(signed.db),
  publications: await readPublications(signed.db),
  subscriptions: await readSubscriptions(signed.db),
  eventTriggers: await readEventTriggers(signed.db),
  foreignTables: await readForeignTables(signed.db),
  scheduler: await readScheduler(signed.db),
})

/** The workflow of the database, read as the reader. */
export function useWorkflow(): Workflow {
  const signed = useSession()
  const { catalog } = signed
  const read = useRead(['workflow'], readWorkflow)
  const data = read.data
  const [scanned, setScanned] = useState<Map<string, Scanned> | null>(null)
  // The bodies are read as soon as there are any: without them most routines seem to touch
  // nothing. Only a routine's body and a job's command are read: a view's and a trigger's
  // edges PostgreSQL records. The reader is a parser of its own, fetched here and not with
  // the other pages.
  // A page that cannot fetch it draws what PostgreSQL records and what was declared.
  useEffect(() => {
    if (!data) return
    let live = true
    import('@platform/core/workflow')
      .then(({ scan }) => {
        const next = new Map<string, Scanned>()
        for (const node of workflowOf({ ...data, catalog, scanned: unread }).nodes)
          if (node.definition && (node.kind === 'routine' || node.kind === 'job'))
            next.set(node.id, scan(node.definition))
        return next
      })
      .catch(() => unread)
      .then((next) => {
        if (live) setScanned(next)
      })
    return () => {
      live = false
    }
  }, [data, catalog])
  const model = useMemo(
    () => (data && scanned ? workflowOf({ ...data, catalog, scanned }) : null),
    [data, catalog, scanned]
  )
  const flows = useMemo(() => (model ? flowsOf(model) : []), [model])
  const scheduler = data?.scheduler
  const context = useMemo<BuildContext>(
    () => ({ signed, scheduler: scheduler ?? none }),
    [signed, scheduler]
  )
  const adjust = mayAdjust(signed)
  const gaps = useMemo(
    () => (model && adjust ? gapsOf(context, model) : []),
    [context, model, adjust]
  )
  return {
    data,
    model,
    flows,
    context,
    adjust,
    gaps,
    pending: read.isPending || (!!data && !model),
  }
}
