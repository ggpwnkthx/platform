import type { JobAttempt, PipelineInfo, PipelineStep, QueuedJob, StepInput } from '@platform/core'

/**
 * The plan of a pipeline, as the page holds it while it is planned: the steps as they are
 * saved, and as they are being made — and the drawing of them, with what a run says of each.
 * Nothing here opens a database: a plan is made of a definition and, where one is chosen,
 * of the jobs and attempts of a run.
 */

/** A pipeline as it is being planned: its name, its notes, whom it is shared with, its steps. */
export interface Draft {
  name: string
  notes: string
  /** Nobody (''), PUBLIC ('public') or a role, by name. */
  shared_with: string
  steps: PipelineStep[]
}

/** The draft of a pipeline as it is saved. */
export const draftOf = (pipeline: PipelineInfo): Draft => ({
  name: pipeline.name,
  notes: pipeline.notes ?? '',
  shared_with: pipeline.shared_with ?? '',
  steps: structuredClone(pipeline.definition?.steps ?? []),
})

/** A pipeline with no steps yet, as a new one is made. */
export const newDraft = (): Draft => ({ name: '', notes: '', shared_with: '', steps: [] })

/** Whether the draft is what is saved: the same name, the same notes, the same steps. */
export const changed = (saved: PipelineInfo | null, draft: Draft): boolean => {
  if (!saved) return draft.name.trim() !== '' || draft.notes.trim() !== '' || draft.steps.length > 0
  return (
    saved.name !== draft.name ||
    (saved.notes ?? '') !== draft.notes ||
    (saved.shared_with ?? '') !== draft.shared_with ||
    JSON.stringify(saved.definition?.steps ?? []) !== JSON.stringify(draft.steps)
  )
}

/** The steps written before this one: what it may come after, and be given from. */
export const before = (steps: PipelineStep[], name: string | null): string[] => {
  const at = name === null ? steps.length : steps.findIndex((step) => step.name === name)
  return steps.slice(0, at < 0 ? steps.length : at).map((step) => step.name)
}

/** What a step says it is given, as a step's card says it. */
export const givenOf = (step: PipelineStep): string => {
  const input = step.input ?? {}
  const keys = Object.keys(input)
  if (keys.length === 0) return 'Given the run’s payload'
  return `Given ${keys.join(', ')}`
}

/** The step a thing of a step's input comes from, or nothing where it names none. */
const sourceOf = (value: StepInput): string => (typeof value === 'string' ? value : value.step)

/** A step added at the end of the plan, coming after the step it was added from. */
export const withStep = (
  steps: PipelineStep[],
  step: PipelineStep,
  after?: string
): PipelineStep[] => [...steps, after && !step.after?.length ? { ...step, after: [after] } : step]

/**
 * A step written over, where it stands. A step renamed takes its name with it: every step
 * that comes after it, and everything it is given from it, is made to say the new name.
 */
export const withStepReplaced = (
  steps: PipelineStep[],
  name: string,
  step: PipelineStep
): PipelineStep[] =>
  steps.map((one) => {
    if (one.name === name) return step
    if (name === step.name) return one
    return {
      ...one,
      ...(one.after ? { after: one.after.map((said) => (said === name ? step.name : said)) } : {}),
      ...(one.input
        ? {
            input: Object.fromEntries(
              Object.entries(one.input).map(([key, value]) => [
                key,
                sourceOf(value) === name
                  ? typeof value === 'string'
                    ? step.name
                    : { ...value, step: step.name }
                  : value,
              ])
            ),
          }
        : {}),
    }
  })

/**
 * A step taken away, and every mention of it in what follows: no step waits for it, and
 * nothing is given from it. A step left with nothing to come after starts the run.
 */
export const withoutStep = (steps: PipelineStep[], name: string): PipelineStep[] =>
  steps
    .filter((step) => step.name !== name)
    .map((step) => {
      const after = step.after?.filter((said) => said !== name)
      const input = Object.entries(step.input ?? {})
        .filter(([, value]) => sourceOf(value) !== name)
        .map(([key, value]) => [key, value] as const)
      return {
        ...step,
        ...(after?.length ? { after } : { after: undefined }),
        ...(input.length ? { input: Object.fromEntries(input) } : { input: undefined }),
      }
    })

/** One step of the drawing, and what the chosen run says of it. */
export interface StepNode {
  /** The step's name, which is what a run's job of it is called too. */
  id: string
  step: PipelineStep
  /** Its job in the chosen run; nothing where no run is chosen, or it has not been queued. */
  job: QueuedJob | null
  /** Its attempts in the chosen run, the first first. */
  attempts: JobAttempt[]
  /** Nothing comes before it: it is queued when the run starts. */
  starts: boolean
}

/** A line of the drawing: the step it comes from, and the step that waits for it. */
export interface StepEdge {
  id: string
  from: string
  to: string
}

/** A plan as it is drawn. */
export interface PlanModel {
  nodes: StepNode[]
  edges: StepEdge[]
}

/** The plan of these steps, with what the jobs and attempts of one run say of each. */
export function planOf(
  steps: PipelineStep[],
  jobs: readonly QueuedJob[] = [],
  attempts: readonly JobAttempt[] = []
): PlanModel {
  const names = new Set(steps.map((step) => step.name))
  const nodes = steps.map((step) => ({
    id: step.name,
    step,
    job: jobs.find((job) => job.step === step.name) ?? null,
    attempts: attempts
      .filter((attempt) => attempt.step === step.name)
      .sort((one, other) => one.attempt - other.attempt),
    starts: !step.after?.some((said) => names.has(said)),
  }))
  const edges = steps.flatMap((step) =>
    (step.after ?? [])
      .filter((said) => names.has(said) && said !== step.name)
      .map((said) => ({ id: `${said}->${step.name}`, from: said, to: step.name }))
  )
  return { nodes, edges }
}

/** What a run has come to, from its jobs: nothing yet, waiting, running, done or failed. */
export type RunState = 'empty' | 'waiting' | 'running' | 'done' | 'failed'

export const runState = (jobs: readonly QueuedJob[]): RunState => {
  if (jobs.length === 0) return 'empty'
  if (jobs.some((job) => job.state === 'dead')) return 'failed'
  if (jobs.some((job) => job.state === 'claimed')) return 'running'
  if (jobs.every((job) => job.state === 'done')) return 'done'
  return 'waiting'
}

/** The lines under a step's name on its card: why it is in the plan, and what it is given. */
export const linesOf = (node: StepNode): string[] => [
  node.starts ? 'Starts the run' : `After ${(node.step.after ?? []).join(', ')}`,
  givenOf(node.step),
  ...(node.job
    ? [`${node.job.state}${node.job.attempts > 1 ? ` · ${node.job.attempts} attempts` : ''}`]
    : []),
]

/** What a job is called in words, for a badge and for a reader who cannot see it. */
export const stateOf = (node: StepNode): string | null => node.job?.state ?? null

/**
 * What an attempt took, in words: milliseconds under a second, then seconds, then minutes
 * and seconds, then hours and minutes. An attempt that has not ended has not ended, and a
 * length the page cannot read — a moment written in a way it does not know — is unknown
 * rather than a wrong length.
 */
export function took(start: string, end: string | null): string {
  if (!end) return 'not ended'
  const ms = Date.parse(end) - Date.parse(start)
  if (!Number.isFinite(ms) || ms < 0) return 'unknown'
  if (ms < 1_000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)} s`
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1_000)} s`
  return `${Math.floor(ms / 3_600_000)} h ${Math.round((ms % 3_600_000) / 60_000)} min`
}

/**
 * What is wrong with a definition, in words, or nothing where it holds together. This says
 * what the page can see before PostgreSQL is asked; PostgreSQL says the rest, in its own
 * words, when the plan is saved.
 */
export function faultOf(draft: Draft): string | null {
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(draft.name)) return 'A pipeline is named by a lowercase word.'
  if (draft.steps.length === 0) return 'A pipeline is made of steps, and this one has none.'
  const seen: string[] = []
  for (const step of draft.steps) {
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(step.name)) return 'A step is named by a lowercase word.'
    if (seen.includes(step.name)) return `Two steps are named ${step.name}.`
    if (!step.handler) return `Step ${step.name} names no handler.`
    for (const said of step.after ?? [])
      if (!seen.includes(said))
        return `Step ${step.name} comes after ${said}, which is not written before it.`
    for (const [key, value] of Object.entries(step.input ?? {}))
      if (!seen.includes(sourceOf(value)))
        return `Step ${step.name} is given ${key}, which is not from a step written before it.`
    seen.push(step.name)
  }
  return null
}
