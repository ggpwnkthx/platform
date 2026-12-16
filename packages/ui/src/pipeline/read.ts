import {
  attemptsOfRun,
  handlers,
  jobsOfRun,
  pipelines,
  pipelineRuns,
  type JobAttempt,
  type QueuedJob,
} from '@platform/core'
import { useRead } from '../app/read.ts'
import type { Signed } from '../session/session.ts'

/**
 * What the planner reads of the database: the handlers a step may name, the pipelines there
 * are to plan, and the runs of them. Each is read as the reader, so PostgreSQL shows the
 * pipelines they made or are shared with or may work, and nobody else's.
 */

/** Everything the rail and the plan are drawn from. */
const readPipelines = async (signed: Signed) => ({
  handlers: await handlers(signed.db),
  pipelines: await pipelines(signed.db),
  runs: await pipelineRuns(signed.db),
})

/** The handlers, the pipelines and the runs, as the reader may see them. */
export function usePipelines() {
  const read = useRead(['pipelines'], readPipelines)
  return {
    handlers: read.data?.handlers ?? [],
    pipelines: read.data?.pipelines ?? [],
    runs: read.data?.runs ?? [],
    pending: read.isPending,
    failed: read.isError ? read.error : null,
  }
}

/** No jobs and no attempts: one of each, so that a plan drawn without a run is not made afresh. */
const noJobs: QueuedJob[] = []
const noAttempts: JobAttempt[] = []
const nothing = { jobs: noJobs, attempts: noAttempts }

/** The jobs and the attempts of one run; nothing where no run is chosen. */
export function useRun(run: string | null) {
  const read = useRead(['pipeline-run', run ?? ''], async (signed: Signed) =>
    run
      ? { jobs: await jobsOfRun(signed.db, run), attempts: await attemptsOfRun(signed.db, run) }
      : nothing
  )
  return {
    jobs: read.data?.jobs ?? noJobs,
    attempts: read.data?.attempts ?? noAttempts,
    pending: read.isPending,
  }
}
