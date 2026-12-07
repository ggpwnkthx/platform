import { type Db, read } from '../db.ts'

/**
 * The workflow: what runs, and what it touches. Nothing here is a thing the platform keeps —
 * the nodes are the objects PostgreSQL already holds, read through the catalog the interface
 * has — and these are the questions that catalog does not answer: the edges PostgreSQL
 * itself records, the few kinds of object it does not list, the edges a person declares, the
 * jobs the scheduler runs, and the layouts the graph is drawn by.
 */

/** An edge PostgreSQL records: a view's reads, a trigger's table and function, a publication. */
export interface RecordedEdge {
  from_kind: string
  from_schema: string | null
  from_name: string
  to_kind: string
  to_schema: string | null
  to_name: string
  /** reads, writes, calls, fires or publishes. */
  kind: string
}

/** An edge a person declared for a routine, whose body PostgreSQL keeps no dependency for. */
export interface DeclaredEdge {
  id: string
  /** The routine, as regprocedure writes it: `campaigns.refresh()`. */
  routine: string
  target_kind: string
  /** `schema.name` for a relation, a signature for a routine. */
  target: string
  kind: string
  note: string | null
  created_by: string
  version: number
}

/** A publication: what it carries, and of how many tables. */
export interface PublicationInfo {
  name: string
  owner: string
  puballtables: boolean
  pubinsert: boolean
  pubupdate: boolean
  pubdelete: boolean
  pubtruncate: boolean
  tables: number
}

/** A subscription. PostgreSQL reads them as a superuser alone, so this is often empty. */
export interface SubscriptionInfo {
  name: string
  owner: string
  enabled: boolean
  publications: string[]
}

/** An event trigger: what it is of, whether it is enabled, and the function it calls. */
export interface EventTriggerInfo {
  name: string
  event: string
  enabled: boolean
  function: string
  owner: string
}

/** A foreign table, and the server it is of. */
export interface ForeignTableInfo {
  schema: string
  name: string
  server: string
  owner: string
}

/** A job the scheduler holds, as its owner may see it. */
export interface JobInfo {
  jobid: number
  name: string | null
  schedule: string
  command: string
  username: string
  active: boolean
}

/** One run of a job: how it ended, and what it said. */
export interface JobRunInfo {
  jobid: number
  runid: number
  status: string
  start_time: string
  end_time: string | null
  return_message: string | null
}

/** A named way the graph is drawn: where its nodes sit and what the page shows. */
export interface WorkflowLayoutRow {
  id: string
  name: string
  shared_with: string | null
  is_default: boolean
  definition: unknown
  created_by: string
  version: number
}

/**
 * The scheduler, as the caller may use it: whether it is installed, whether its jobs may be
 * read, and the jobs and their last runs. A server without it, and a caller who may not read
 * its schema, are both said so rather than shown as an empty list.
 */
export interface Scheduler {
  installed: boolean
  /** The caller may read the jobs: they have the scheduler's schema. */
  readable: boolean
  /** Why not, when they may not. */
  refused: string | null
  jobs: JobInfo[]
  runs: JobRunInfo[]
}

/** The edges PostgreSQL records, between objects the caller may see. */
export const recordedEdges = (db: Db) =>
  read<RecordedEdge>(db, 'SELECT * FROM platform.catalog_workflow_edges')

/** The edges a person declared, where the caller may see both ends. */
export const declaredEdges = (db: Db) =>
  read<DeclaredEdge>(
    db,
    `SELECT id, routine, target_kind, target, kind, note, created_by, version
       FROM platform.workflow_edges ORDER BY routine, kind, target`
  )

export const publications = (db: Db) =>
  read<PublicationInfo>(db, 'SELECT * FROM platform.catalog_publications ORDER BY name')
export const subscriptions = (db: Db) =>
  read<SubscriptionInfo>(db, 'SELECT * FROM platform.catalog_subscriptions ORDER BY name')
export const eventTriggers = (db: Db) =>
  read<EventTriggerInfo>(db, 'SELECT * FROM platform.catalog_event_triggers ORDER BY name')
export const foreignTables = (db: Db) =>
  read<ForeignTableInfo>(db, 'SELECT * FROM platform.catalog_foreign_tables ORDER BY schema, name')

/** The layouts of the workflow graph, as the caller may see them. */
export const workflowLayouts = (db: Db) =>
  read<WorkflowLayoutRow>(
    db,
    `SELECT id, name, shared_with, is_default, definition, created_by, version
       FROM platform.workflow_layouts ORDER BY is_default DESC, name`
  )

/**
 * The scheduler, its jobs and their last runs. The extension may not be there at all, and a
 * caller may not be given its schema: both are answered, neither is an error.
 */
export async function scheduler(db: Db, runs = 200): Promise<Scheduler> {
  const [installed] = await read<{ installed: boolean }>(
    db,
    `SELECT EXISTS (SELECT FROM pg_extension WHERE extname = 'pg_cron') AS installed`
  )
  if (!installed?.installed)
    return { installed: false, readable: false, refused: null, jobs: [], runs: [] }
  try {
    const jobs = await read<JobInfo>(
      db,
      `SELECT jobid, jobname AS name, schedule, command, username, active
         FROM cron.job ORDER BY jobname NULLS LAST, jobid`
    )
    const runsRead = await read<JobRunInfo>(
      db,
      `SELECT jobid, runid, status, start_time, end_time, return_message
         FROM cron.job_run_details ORDER BY start_time DESC LIMIT $1`,
      [runs]
    )
    return { installed: true, readable: true, refused: null, jobs, runs: runsRead }
  } catch (error) {
    // The schema is not the caller's: say what the database said, and show no jobs.
    return {
      installed: true,
      readable: false,
      refused: (error as Error).message,
      jobs: [],
      runs: [],
    }
  }
}
