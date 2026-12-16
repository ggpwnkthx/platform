import type { JobState, QueuedJob } from '../catalog/jobs.ts'
import { type Db, read, sqlState } from '../db.ts'

/**
 * The handler's side of a job: what a process outside PostgreSQL says to the database to
 * start a run, to take work, to hold it and to finish it. Each is one call of a function of
 * the platform's own, run as the handler's role — so PostgreSQL, and not this, decides which
 * pipelines a role may start and which jobs it may claim.
 *
 * This module is fetched by a handler, not by the pages: it is the one part of the jobs that
 * is written for a process rather than for a person.
 */

/** Start a run of a pipeline, and answer its id. With a key, a run already started under that
 * key is answered again rather than started a second time. */
export async function enqueue(
  db: Db,
  pipeline: string,
  payload: Record<string, unknown> = {},
  key?: string
): Promise<string> {
  const [row] = await read<{ run: string }>(
    db,
    `SELECT platform.enqueue($1, $2::jsonb, $3) AS run`,
    [pipeline, JSON.stringify(payload), key ?? null]
  )
  if (!row) throw new Error('The database answered no run.')
  return row.run
}

/** Claim the jobs of one handler that are ready: those queued and due, and those whose claim
 * has run out. Each is locked as it is handed out, so no two handlers are given the same job. */
export const claimJobs = (db: Db, handler: string, limit = 1, lease?: string) =>
  read<QueuedJob>(db, `SELECT * FROM platform.claim_jobs($1, $2, $3::interval)`, [
    handler,
    limit,
    lease ?? null,
  ])

/** Renew the claim of a job: whether it is still the caller's. A job another handler has taken
 * since is not, and its work is no longer the caller's to end. */
export async function heartbeatJob(db: Db, job: string, lease?: string): Promise<boolean> {
  const [row] = await read<{ held: boolean }>(
    db,
    `SELECT platform.heartbeat_job($1, $2::interval) AS held`,
    [job, lease ?? null]
  )
  return row?.held ?? false
}

/** Finish a job as done or as failed, and answer what it became: done, queued again for
 * later, or dead with its attempts spent. */
export async function finishJob(
  db: Db,
  job: string,
  outcome: 'done' | 'failed',
  result?: Record<string, unknown>,
  error?: string
): Promise<JobState> {
  const [row] = await read<{ state: JobState }>(
    db,
    `SELECT platform.finish_job($1, $2, $3::jsonb, $4) AS state`,
    [job, outcome, result ? JSON.stringify(result) : null, error ?? null]
  )
  if (!row) throw new Error('The database answered no state.')
  return row.state
}

/** What one handler does: which handler it runs, and what it makes of each job. */
export interface Work {
  /** The handler this process runs: the name the jobs it claims carry. */
  handler: string
  /** What one job comes to. What it returns is the job's result, which later steps are
   * given, and null where it has nothing to return; a thrown error is the job failed, and is
   * said in its own words. */
  run(job: QueuedJob): Promise<Record<string, unknown> | null>
  /** How many jobs are claimed at once. One, where it says nothing. */
  batch?: number
  /** How long a claim holds, as PostgreSQL writes an interval. The handler's own, where it
   * says nothing. */
  lease?: string
  /** How often a claim is renewed while a job runs, in milliseconds: half a minute, where it
   * says nothing. A lease should be longer than twice this, or a job outlives its claim. */
  renewEvery?: number
}

/** What a claimed job came to: done, queued again for later, dead — or lost, where the claim
 * ran out and another handler holds the job now. */
export interface Ended {
  job: string
  step: string
  outcome: JobState | 'lost'
  /** What the handler said, where it failed. */
  error?: string
}

/**
 * One pass of a handler: claim what is ready for it, do it, and say how each job ended. A
 * handler that has more to do calls this again — as often as it likes, or when it is woken by
 * the channel platform_jobs, on which the database announces a run's id as work is queued.
 *
 * A claim is renewed while a job runs. A job that outlives its claim anyway is lost: another
 * handler may have taken it, and this one says so rather than ending work that is no longer
 * its own. What such a handler has already done outside the database is its own to undo, which
 * is why a step that may be tried twice is written to be done twice without harm.
 */
export async function work(db: Db, handler: Work): Promise<Ended[]> {
  const claimed = await claimJobs(db, handler.handler, handler.batch ?? 1, handler.lease)
  const ended: Ended[] = []
  for (const job of claimed) {
    let lost = false
    const renew = setInterval(() => {
      heartbeatJob(db, job.id, handler.lease)
        .then((held) => {
          if (!held) lost = true
        })
        .catch(() => undefined)
    }, handler.renewEvery ?? 30_000)
    const finish = async (
      outcome: 'done' | 'failed',
      result?: Record<string, unknown>,
      error?: string
    ): Promise<Ended> => {
      try {
        const state = await finishJob(db, job.id, outcome, result, error)
        return { job: job.id, step: job.step, outcome: state, ...(error ? { error } : {}) }
      } catch (failure) {
        // The claim is gone: another handler holds the job, and this one says so.
        if (sqlState(failure) !== 'P0002') throw failure
        return { job: job.id, step: job.step, outcome: 'lost', ...(error ? { error } : {}) }
      }
    }
    try {
      const result = await handler.run(job)
      ended.push(
        lost ? { job: job.id, step: job.step, outcome: 'lost' } : await finish('done', result ?? {})
      )
    } catch (error) {
      const said = error instanceof Error ? error.message : String(error)
      ended.push(
        lost
          ? { job: job.id, step: job.step, outcome: 'lost', error: said }
          : await finish('failed', undefined, said)
      )
    } finally {
      clearInterval(renew)
    }
  }
  return ended
}
