import { id, ident, InvalidName, list, lit, objectName, stmt } from '@platform/core'
import type { Statements } from '../change/run.ts'

/**
 * What may be done to a workflow's objects, as the statements the interface shows before it
 * runs them. Nothing here is a statement of the platform's own making beyond the scheduler's
 * functions: a job is paused, resumed and taken away through pg_cron, a trigger and a
 * materialized view through PostgreSQL's own DDL, and a declaration and a layout through the
 * platform's tables — all as the reader, and all shown first.
 */

/** Schedule a command under a name, so that applying it again changes the job it made. */
export const scheduleStatements = (name: string, schedule: string, command: string): Statements => [
  { sql: 'SELECT cron.schedule($1, $2, $3)', parameters: [name, schedule, command] },
]

/** Pause a job, or resume it. */
export const jobActiveStatements = (jobid: number, active: boolean): Statements => [
  { sql: 'SELECT cron.alter_job($1, active => $2)', parameters: [jobid, active] },
]

/** Take a job away. Its runs stay in the scheduler's history. */
export const unscheduleStatements = (jobid: number): Statements => [
  { sql: 'SELECT cron.unschedule($1)', parameters: [jobid] },
]

/** Run a job's command now, as the reader: what the scheduler would run, in this session. */
export const runNowStatements = (command: string): Statements => [{ sql: command }]

/** Enable a trigger, or disable it. */
export const triggerStatements = (
  schema: string,
  table: string,
  name: string,
  enable: boolean
): Statements => [
  {
    sql: `ALTER TABLE ${ident(schema, table)} ${enable ? 'ENABLE' : 'DISABLE'} TRIGGER ${ident(name)}`,
    alone: true,
  },
]

/** Refresh a materialized view. */
export const refreshStatements = (schema: string, name: string): Statements => [
  { sql: `REFRESH MATERIALIZED VIEW ${ident(schema, name)}`, alone: true },
]

/**
 * Make a publication of tables, carrying the operations named. A publication is not of a
 * schema, and PostgreSQL asks that the reader own every table it carries.
 */
export const publicationStatements = (
  name: string,
  tables: { schema: string; name: string }[],
  operations: string[]
): Statements => {
  if (!tables.length) throw new InvalidName('Choose a table for it to carry.')
  const publish = operations.length ? operations.join(', ') : 'insert, update, delete, truncate'
  return [
    stmt`CREATE PUBLICATION ${id(objectName(name, 'publication'))} FOR TABLE ${list(
      tables.map((table) => id(table.schema, table.name))
    )} WITH (publish = ${lit(publish)})`,
  ]
}

/** Carry one more table in a publication that is already there. */
export const addToPublicationStatements = (
  publication: string,
  schema: string,
  table: string
): Statements => [stmt`ALTER PUBLICATION ${id(publication)} ADD TABLE ${id(schema, table)}`]

/** Declare what a routine touches, where its body cannot say. */
export const declareStatements = (
  routine: string,
  targetKind: string,
  target: string,
  kind: string,
  note: string | null
): Statements => [
  {
    sql: `INSERT INTO platform.workflow_edges (routine, target_kind, target, kind, note)
          VALUES ($1, $2, $3, $4, $5)`,
    parameters: [routine, targetKind, target, kind, note],
  },
]

/** Take a declaration away, under the version the reader saw. */
export const undeclareStatements = (id: string, version: number): Statements => [
  {
    sql: 'DELETE FROM platform.workflow_edges WHERE id = $1 AND version = $2',
    parameters: [id, version],
    changesARow: true,
  },
]

/** Save the way the graph is drawn under a name. */
export const saveLayoutStatements = (
  name: string,
  sharedWith: string | null,
  definition: unknown
): Statements => [
  {
    sql: `INSERT INTO platform.workflow_layouts (name, shared_with, definition)
          VALUES ($1, $2, $3::jsonb)`,
    parameters: [name, sharedWith, JSON.stringify(definition)],
  },
]

/** Replace what a layout draws, under the version the reader saw. */
export const updateLayoutStatements = (
  id: string,
  version: number,
  definition: unknown
): Statements => [
  {
    sql: `UPDATE platform.workflow_layouts SET definition = $3::jsonb WHERE id = $1 AND version = $2`,
    parameters: [id, version, JSON.stringify(definition)],
    changesARow: true,
  },
]

/** Take a layout away, under the version the reader saw. */
export const deleteLayoutStatements = (id: string, version: number): Statements => [
  {
    sql: 'DELETE FROM platform.workflow_layouts WHERE id = $1 AND version = $2',
    parameters: [id, version],
    changesARow: true,
  },
]
