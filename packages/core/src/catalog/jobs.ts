import { type Db, read } from '../db.ts'

/**
 * The jobs: work that a process outside PostgreSQL claims and does. A handler is such a
 * process, named; a pipeline is steps in an order, each naming the handler that does it; a
 * run is one start of a pipeline; a job is one step of a run, waiting in the queue until a
 * handler claims it; and an attempt is what one claim of one job did.
 *
 * Each of these is read as the caller, so PostgreSQL's own policies decide what a role
 * reaches: a person is shown the handlers they made or may run, the pipelines they made or
 * are shared with or may work, and the jobs and attempts of those — and nothing else.
 */

/** A handler: a process outside PostgreSQL that claims work, and who may run it. */
export interface HandlerInfo {
  id: string
  name: string
  /** The role whose members may claim what this handler is given. */
  runner: string
  /** How long a claim holds before another may take the job, as PostgreSQL writes it. */
  lease: string
  /** How many attempts a job of this handler has. */
  attempts: number
  notes: string | null
  created_by: string
  version: number
}

/**
 * What a step is given from a step before it: the name of that step, for its whole result,
 * or the step and a path into its result.
 */
export type StepInput = string | { step: string; path?: string[] }

/** One step of a pipeline: what it is called, who does it, what it comes after and is given. */
export interface PipelineStep {
  name: string
  handler: string
  /** The steps that must be done before this one is queued. None: the step starts the run. */
  after?: string[]
  /** What the step is given, by key; the run's payload where it says nothing. */
  input?: Record<string, StepInput>
}

/** What a pipeline is made of, in the order the work is done. */
export interface PipelineDefinition {
  steps: PipelineStep[]
}

/** A pipeline: steps in an order, and who else may start a run of it. */
export interface PipelineInfo {
  id: string
  name: string
  /** Nobody (null), PUBLIC ('public') or a role, by name. */
  shared_with: string | null
  definition: PipelineDefinition
  notes: string | null
  created_by: string
  version: number
}

/** One start of a pipeline: the pipeline as it was then, and what it was given. */
export interface PipelineRunInfo {
  id: string
  pipeline: string
  /** What the one who started it named it, so that starting it again is the same run. */
  key: string | null
  definition: PipelineDefinition
  payload: Record<string, unknown>
  created_at: string
  created_by: string
}

/** What a job is: waiting, held by a handler, done, or dead with its attempts spent. */
export type JobState = 'queued' | 'claimed' | 'done' | 'dead'

/** One step of one run, and what it has come to. */
export interface QueuedJob {
  id: string
  run: string
  pipeline: string
  step: string
  handler: string
  /** What the step is given: the run's payload, or the parts of earlier results it named. */
  payload: Record<string, unknown>
  state: JobState
  attempts: number
  max_attempts: number
  /** When it may next be claimed: later, where it is tried again after a failure. */
  run_after: string
  claimed_by: string | null
  claimed_until: string | null
  /** What the handler returned, once it is done. */
  result: Record<string, unknown> | null
  error: string | null
  created_at: string
  updated_at: string
  created_by: string
}

/** How an attempt ended: still held, done, or failed. */
export type AttemptStatus = 'running' | 'done' | 'failed'

/** What one claim of one job did. */
export interface JobAttempt {
  id: string
  job: string
  run: string
  pipeline: string
  step: string
  handler: string
  attempt: number
  claimed_by: string
  started_at: string
  ended_at: string | null
  status: AttemptStatus
  message: string | null
}

/** The handlers the caller made or may run. */
export const handlers = (db: Db) =>
  read<HandlerInfo>(
    db,
    `SELECT id, name, runner, lease::text AS lease, attempts, notes, created_by, version
       FROM platform.handlers ORDER BY name`
  )

/** The pipelines the caller made, is shared with, or may work. */
export const pipelines = (db: Db) =>
  read<PipelineInfo>(
    db,
    `SELECT id, name, shared_with, definition, notes, created_by, version
       FROM platform.pipelines ORDER BY name`
  )

/** The runs the caller may see, newest first. */
export const pipelineRuns = (db: Db, most = 200) =>
  read<PipelineRunInfo>(
    db,
    `SELECT id, pipeline, key, definition, payload, created_at, created_by
       FROM platform.pipeline_runs ORDER BY created_at DESC LIMIT $1`,
    [most]
  )

/** The jobs the caller may see, newest first. */
export const queuedJobs = (db: Db, most = 500) =>
  read<QueuedJob>(
    db,
    `SELECT id, run, pipeline, step, handler, payload, state, attempts, max_attempts, run_after,
            claimed_by, claimed_until, result, error, created_at, updated_at, created_by
       FROM platform.job_queue ORDER BY created_at DESC LIMIT $1`,
    [most]
  )

/** The jobs of one run, in the order the pipeline's steps are written. */
export const jobsOfRun = (db: Db, run: string) =>
  read<QueuedJob>(
    db,
    `SELECT id, run, pipeline, step, handler, payload, state, attempts, max_attempts, run_after,
            claimed_by, claimed_until, result, error, created_at, updated_at, created_by
       FROM platform.job_queue WHERE run = $1 ORDER BY created_at, step`,
    [run]
  )

/** The attempts of the jobs the caller may see, newest first. */
export const jobAttempts = (db: Db, most = 200) =>
  read<JobAttempt>(
    db,
    `SELECT id, job, run, pipeline, step, handler, attempt, claimed_by, started_at, ended_at,
            status, message
       FROM platform.job_runs ORDER BY started_at DESC LIMIT $1`,
    [most]
  )

/** The attempts of one run, the first first. */
export const attemptsOfRun = (db: Db, run: string) =>
  read<JobAttempt>(
    db,
    `SELECT id, job, run, pipeline, step, handler, attempt, claimed_by, started_at, ended_at,
            status, message
       FROM platform.job_runs WHERE run = $1 ORDER BY started_at, attempt`,
    [run]
  )
