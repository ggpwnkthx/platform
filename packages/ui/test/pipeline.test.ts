/**
 * Planning a pipeline: what a step added, changed and taken away does to the plan, what a
 * plan is drawn as, what the jobs of a run say of it, and what the page says is wrong with
 * a definition before PostgreSQL is asked. None of this opens a database: a plan is made of
 * a definition and, where one is chosen, of a run's jobs and attempts.
 */
import { describe, expect, test } from 'bun:test'
import type { JobAttempt, PipelineInfo, PipelineStep, QueuedJob } from '@platform/core'
import {
  before,
  changed,
  draftOf,
  faultOf,
  givenOf,
  linesOf,
  newDraft,
  planOf,
  runState,
  took,
  withStep,
  withStepReplaced,
  withoutStep,
} from '../src/pipeline/model.ts'

const steps: PipelineStep[] = [
  { name: 'extract', handler: 'extractor' },
  {
    name: 'geocode',
    handler: 'geocoder',
    after: ['extract'],
    input: { rows: { step: 'extract', path: ['rows'] }, all: 'extract' },
  },
  { name: 'load', handler: 'loader', after: ['geocode'] },
]

const pipeline = (over: Partial<PipelineInfo> = {}): PipelineInfo => ({
  id: 'e4d1',
  name: 'nightly',
  shared_with: null,
  notes: null,
  definition: { steps },
  created_by: 'ada',
  version: 1,
  ...over,
})

const job = (over: Partial<QueuedJob> = {}): QueuedJob => ({
  id: 'j1',
  run: 'r1',
  pipeline: 'nightly',
  step: 'extract',
  handler: 'extractor',
  payload: {},
  state: 'queued',
  attempts: 0,
  max_attempts: 3,
  run_after: '2026-01-01 03:17:00+00',
  claimed_by: null,
  claimed_until: null,
  result: null,
  error: null,
  created_at: '2026-01-01 03:17:00+00',
  updated_at: '2026-01-01 03:17:00+00',
  created_by: 'ada',
  ...over,
})

const attempt = (over: Partial<JobAttempt> = {}): JobAttempt => ({
  id: 'a1',
  job: 'j1',
  run: 'r1',
  pipeline: 'nightly',
  step: 'extract',
  handler: 'extractor',
  attempt: 1,
  claimed_by: 'worker',
  started_at: '2026-01-01 03:17:00.000+00',
  ended_at: null,
  status: 'running',
  message: null,
  ...over,
})

describe('the plan of a pipeline', () => {
  test('a draft is the pipeline as it is saved, and is unchanged until it is made otherwise', () => {
    const saved = pipeline()
    const draft = draftOf(saved)
    expect(draft).toEqual({ name: 'nightly', notes: '', shared_with: '', steps })
    expect(changed(saved, draft)).toBe(false)
    // What is held is a copy: a step added to the plan is not a step of the saved pipeline.
    const made = { ...draft, steps: withStep(draft.steps, { name: 'audit', handler: 'auditor' }) }
    expect(changed(saved, made)).toBe(true)
    expect(saved.definition.steps).toHaveLength(3)
    expect(changed(null, newDraft())).toBe(false)
  })

  test('a step may come after, and be given from, the steps written before it', () => {
    expect(before(steps, 'geocode')).toEqual(['extract'])
    expect(before(steps, 'extract')).toEqual([])
    // A step being added may come after any of them.
    expect(before(steps, null)).toEqual(['extract', 'geocode', 'load'])
  })

  test('a step added after another comes after it, and one that says what it comes after keeps it', () => {
    expect(withStep(steps, { name: 'audit', handler: 'auditor' }, 'load')).toEqual([
      ...steps,
      { name: 'audit', handler: 'auditor', after: ['load'] },
    ])
    const said = { name: 'audit', handler: 'auditor', after: ['extract'] }
    expect(withStep(steps, said, 'load').at(-1)).toEqual(said)
  })

  test('a step renamed takes its name with it: what comes after it, and is given from it', () => {
    const renamed = withStepReplaced(steps, 'extract', { name: 'pull', handler: 'extractor' })
    expect(renamed.map((step) => step.name)).toEqual(['pull', 'geocode', 'load'])
    expect(renamed[1]?.after).toEqual(['pull'])
    expect(renamed[1]?.input).toEqual({
      rows: { step: 'pull', path: ['rows'] },
      all: 'pull',
    })
    // A step written over is what is written: what it said before is not kept, and the steps
    // around it are left as they are.
    const written = withStepReplaced(steps, 'load', { name: 'load', handler: 'writer' })
    expect(written[2]).toEqual({ name: 'load', handler: 'writer' })
    expect(written[1]).toEqual(steps[1])
  })

  test('a step taken away leaves nothing waiting for it, and nothing given from it', () => {
    const without = withoutStep(steps, 'geocode')
    expect(without.map((step) => step.name)).toEqual(['extract', 'load'])
    // The step that waited for it starts the run now.
    expect(without[1]).toEqual({ name: 'load', handler: 'loader' })
    const first = withoutStep(steps, 'extract')
    expect(first[0]).toEqual({ name: 'geocode', handler: 'geocoder' })
  })

  test('what a step is given is said in a line', () => {
    expect(givenOf({ name: 'extract', handler: 'extractor' })).toBe('Given the run’s payload')
    expect(givenOf(steps[1] as PipelineStep)).toBe('Given rows, all')
  })
})

describe('the drawing of a plan', () => {
  test('the steps are the cards, and what each comes after are the lines between them', () => {
    const { nodes, edges } = planOf(steps)
    expect(nodes.map((node) => [node.id, node.starts])).toEqual([
      ['extract', true],
      ['geocode', false],
      ['load', false],
    ])
    expect(edges).toEqual([
      { id: 'extract->geocode', from: 'extract', to: 'geocode' },
      { id: 'geocode->load', from: 'geocode', to: 'load' },
    ])
    // A step that names a step which is not there starts the run, and has no line to it.
    const loose = planOf([{ name: 'one', handler: 'h', after: ['gone'] }])
    expect(loose.nodes[0]?.starts).toBe(true)
    expect(loose.edges).toEqual([])
  })

  test('what a run says of a step is drawn on its card', () => {
    const { nodes } = planOf(
      steps,
      [job({ step: 'extract', state: 'dead', attempts: 3 })],
      [attempt({ attempt: 2, status: 'failed' }), attempt({ id: 'a0', attempt: 1, status: 'done' })]
    )
    const extract = nodes[0]
    expect(extract?.job?.state).toBe('dead')
    // The attempts are the first first, whatever order they were read in.
    expect(extract?.attempts.map((one) => one.attempt)).toEqual([1, 2])
    expect(linesOf(extract!)).toEqual([
      'Starts the run',
      'Given the run’s payload',
      'dead · 3 attempts',
    ])
    // A step with no job of its own in the run says nothing of a state.
    expect(linesOf(nodes[2]!)).toEqual(['After geocode', 'Given the run’s payload'])
  })

  test('a run is waiting, running, done or failed, from its jobs', () => {
    expect(runState([])).toBe('empty')
    expect(runState([job()])).toBe('waiting')
    expect(runState([job({ state: 'claimed' }), job({ id: 'j2', step: 'load' })])).toBe('running')
    expect(runState([job({ state: 'done' })])).toBe('done')
    expect(runState([job({ state: 'done' }), job({ id: 'j2', step: 'load', state: 'dead' })])).toBe(
      'failed'
    )
  })
})

describe('what is wrong with a definition', () => {
  const draft = (over: Partial<ReturnType<typeof draftOf>> = {}) => ({
    ...draftOf(pipeline()),
    ...over,
  })

  test('a definition that holds together is not at fault', () => {
    expect(faultOf(draft())).toBeNull()
  })

  test('a name is a lowercase word, and there is at least one step, named once', () => {
    expect(faultOf(draft({ name: 'Nightly' }))).toBe('A pipeline is named by a lowercase word.')
    expect(faultOf(draft({ steps: [] }))).toBe(
      'A pipeline is made of steps, and this one has none.'
    )
    expect(
      faultOf(
        draft({
          steps: [
            { name: 'one', handler: 'h' },
            { name: 'one', handler: 'h' },
          ],
        })
      )
    ).toBe('Two steps are named one.')
  })

  test('a step comes after, and is given from, steps written before it', () => {
    expect(
      faultOf(
        draft({
          steps: [
            { name: 'second', handler: 'h', after: ['first'] },
            { name: 'first', handler: 'h' },
          ],
        })
      )
    ).toBe('Step second comes after first, which is not written before it.')
    expect(
      faultOf(
        draft({
          steps: [
            { name: 'first', handler: 'h', input: { rows: 'second' } },
            { name: 'second', handler: 'h' },
          ],
        })
      )
    ).toBe('Step first is given rows, which is not from a step written before it.')
  })
})

describe('how long an attempt took', () => {
  test('a length is said in the largest unit that reads', () => {
    expect(took('2026-01-01 03:17:00.000+00', '2026-01-01 03:17:00.350+00')).toBe('350 ms')
    expect(took('2026-01-01 03:17:00+00', '2026-01-01 03:17:01.200+00')).toBe('1.2 s')
    expect(took('2026-01-01 03:17:00+00', '2026-01-01 03:19:05+00')).toBe('2 min 5 s')
    expect(took('2026-01-01 03:17:00+00', '2026-01-01 04:20:00+00')).toBe('1 h 3 min')
  })

  test('an attempt that has not ended, or whose moments cannot be read, says so', () => {
    expect(took('2026-01-01 03:17:00+00', null)).toBe('not ended')
    expect(took('2026-01-01 03:17:00+00', 'whenever')).toBe('unknown')
    expect(took('2026-01-01 03:17:05+00', '2026-01-01 03:17:00+00')).toBe('unknown')
  })
})
