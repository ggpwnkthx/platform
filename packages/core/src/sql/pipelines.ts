import type { PipelineDefinition } from '../catalog/jobs.ts'

/**
 * The statements a pipeline is planned with: making, changing and taking away a pipeline and
 * a handler, and starting a run. Nothing is autosaved: making one is a shown INSERT, changing
 * one is a shown UPDATE under the version the reader saw, and a run is a shown call of
 * platform.enqueue. PostgreSQL decides who may do each, and whether a definition holds
 * together — a pipeline that names a handler nobody may see, or a step that comes after a
 * step written later, is refused there and said so in its own words.
 */

/** What a pipeline is made of, as a form holds it. */
export interface PipelineDraft {
  /** The name a run and a job carry it by: a lowercase word. */
  name: string
  /** What it is for, in the maker's words. */
  notes?: string | null
  /** Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name. */
  shared_with?: string | null
  /** The steps, in the order the work is done. */
  definition: PipelineDefinition
}

const pipelineParameters = (draft: PipelineDraft) => [
  draft.name,
  draft.notes ?? null,
  draft.shared_with ?? null,
  JSON.stringify(draft.definition),
]

/** The statement that makes a pipeline: one INSERT, with the values under it. */
export const pipelineStatement = (draft: PipelineDraft) => ({
  sql: `INSERT INTO platform.pipelines (name, notes, shared_with, definition)
        VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
  parameters: pipelineParameters(draft),
})

/** The statement that changes a pipeline, under the version the reader saw. */
export const pipelineUpdateStatement = (
  id: string,
  version: number | string,
  draft: PipelineDraft
) => ({
  sql: `UPDATE platform.pipelines
        SET name = $1, notes = $2, shared_with = $3, definition = $4::jsonb
        WHERE id = $5 AND version = $6`,
  parameters: [...pipelineParameters(draft), id, version],
})

/** The statement that takes a pipeline away, under the version the reader saw. */
export const pipelineRemoveStatement = (id: string, version: number | string) => ({
  sql: `DELETE FROM platform.pipelines WHERE id = $1 AND version = $2`,
  parameters: [id, version],
})

/** What a handler is made of, as a form holds it. */
export interface HandlerDraft {
  /** The name a step names it by: a lowercase word. */
  name: string
  /** The role whose members may claim its work. */
  runner: string
  /** How long a claim holds before another may take the job, as PostgreSQL writes it. */
  lease?: string
  /** How many attempts a job of it has. */
  attempts?: number
  /** What it does, in the maker's words. */
  notes?: string | null
}

const handlerParameters = (draft: HandlerDraft) => [
  draft.name,
  draft.runner,
  draft.lease || '5 minutes',
  draft.attempts ?? 3,
  draft.notes ?? null,
]

/** The statement that registers a handler: one INSERT, with the values under it. */
export const handlerStatement = (draft: HandlerDraft) => ({
  sql: `INSERT INTO platform.handlers (name, runner, lease, attempts, notes)
        VALUES ($1, $2, $3::interval, $4, $5) RETURNING id`,
  parameters: handlerParameters(draft),
})

/** The statement that changes a handler, under the version the reader saw. */
export const handlerUpdateStatement = (
  id: string,
  version: number | string,
  draft: HandlerDraft
) => ({
  sql: `UPDATE platform.handlers
        SET name = $1, runner = $2, lease = $3::interval, attempts = $4, notes = $5
        WHERE id = $6 AND version = $7`,
  parameters: [...handlerParameters(draft), id, version],
})

/** The statement that takes a handler away, under the version the reader saw. */
export const handlerRemoveStatement = (id: string, version: number | string) => ({
  sql: `DELETE FROM platform.handlers WHERE id = $1 AND version = $2`,
  parameters: [id, version],
})

/**
 * The statement that starts a run of a pipeline and answers its id. With a key, a run already
 * started under that key is answered again rather than started a second time.
 */
export const enqueueStatement = (pipeline: string, payload: unknown = {}, key?: string | null) => ({
  sql: `SELECT platform.enqueue($1, $2::jsonb, $3) AS run`,
  parameters: [pipeline, JSON.stringify(payload ?? {}), key || null],
})
