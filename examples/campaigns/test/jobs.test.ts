/**
 * The jobs against the example's database: the handlers a pipeline names, a run that is
 * started and started again under one key, a step that a handler claims, holds and finishes,
 * what the step after it is given, what a failure comes to, what a job may not be made, and
 * what a person who may run nothing is shown. The world is the example installed in
 * PostgreSQL in memory, as `world()` makes it.
 *
 * The world is one session, so every read and write here names who is asking. The handlers
 * are run by roles of their own, in the group a handler names as its runner — what
 * deploy/images/postgres/sql/handlers.sql makes — and not by the example's people.
 */
import { beforeAll, beforeEach, expect, test, setDefaultTimeout } from 'bun:test'
import {
  handlers,
  jobAttempts,
  jobsOfRun,
  pipelines,
  pipelineRuns,
  queuedJobs,
  sqlState,
} from '@platform/core'
import { claimJobs, enqueue, finishJob, heartbeatJob, work } from '@platform/core/jobs'
import { world, worldTimeout } from './world.ts'

// The world is installed in a PostgreSQL of its own: a test that does so is given the time it takes.
setDefaultTimeout(worldTimeout)

const admin = 'admin@example.com'
const alice = 'alice@example.com'
/** Two processes outside PostgreSQL, in the group the handlers name as their runner. */
const extractor = 'extractor_worker'
const geocoder = 'geocoder_worker'
/** A third, in a group of its own: a handler the first two may not see. */
const loader = 'loader_worker'

let w: Awaited<ReturnType<typeof world>>

/** What a pipeline is made of: a step that starts the run, and one that is given part of its result. */
const nightly = {
  steps: [
    { name: 'extract', handler: 'extractor' },
    {
      name: 'geocode',
      handler: 'geocoder',
      after: ['extract'],
      input: { rows: { step: 'extract', path: ['rows'] }, all: 'extract' },
    },
  ],
}

beforeAll(async () => {
  w = await world()
  const root = await w.root()
  await root.query('CREATE ROLE platform_handlers NOLOGIN')
  await root.query('CREATE ROLE platform_loaders NOLOGIN')
  await root.query(`CREATE ROLE ${extractor} LOGIN`)
  await root.query(`CREATE ROLE ${geocoder} LOGIN`)
  await root.query(`CREATE ROLE ${loader} LOGIN`)
  await root.query(`GRANT platform_users, platform_handlers TO ${extractor}, ${geocoder}`)
  await root.query(`GRANT platform_users, platform_loaders TO ${loader}`)
  const made = await w.as(admin)
  await made.query(
    `INSERT INTO platform.handlers (name, runner, attempts, notes)
     VALUES ('extractor', 'platform_handlers', 2, 'Reads the day''s rows.'),
            ('geocoder', 'platform_handlers', 2, 'Looks a place up.'),
            ('loader', 'platform_loaders', 5, 'Writes what the others made.')`
  )
  await made.query(
    `INSERT INTO platform.pipelines (name, definition) VALUES ('nightly', $1::jsonb)`,
    [JSON.stringify(nightly)]
  )
  await made.query(
    `INSERT INTO platform.pipelines (name, definition) VALUES ('handoff', $1::jsonb)`,
    [
      JSON.stringify({
        steps: [
          { name: 'extract', handler: 'extractor' },
          { name: 'load', handler: 'loader', after: ['extract'] },
        ],
      }),
    ]
  )
})

// Each test starts from an empty queue: what one run leaves behind is not another's to claim.
beforeEach(async () => {
  const root = await w.root()
  await root.query('DELETE FROM platform.job_runs')
  await root.query('DELETE FROM platform.job_queue')
  await root.query('DELETE FROM platform.pipeline_runs')
})

/** The SQLSTATE a statement is refused with as that person, or null where it ran. */
const refused = async (role: string, sql: string, parameters: unknown[] = []) => {
  try {
    await (await w.as(role)).query(sql, parameters)
    return null
  } catch (error) {
    return sqlState(error) ?? 'no state'
  }
}

/** A pipeline of the given name and steps, as the administrator. */
const pipeline = (name: string, definition: unknown) =>
  refused(admin, `INSERT INTO platform.pipelines (name, definition) VALUES ($1, $2::jsonb)`, [
    name,
    JSON.stringify(definition),
  ])

test('a pipeline names handlers its maker may see, and is refused where it does not hold together', async () => {
  const made = await w.as(admin)
  expect((await pipelines(made)).map((one) => one.name)).toEqual(['handoff', 'nightly'])
  expect((await handlers(made)).map((one) => [one.name, one.runner, one.attempts])).toEqual([
    ['extractor', 'platform_handlers', 2],
    ['geocoder', 'platform_handlers', 2],
    ['loader', 'platform_loaders', 5],
  ])
  // A step may come only after steps written before it, which is what makes a cycle
  // impossible; it is named once; it names a handler; and it is given only from steps before it.
  expect(
    await pipeline('late', {
      steps: [
        { name: 'second', handler: 'geocoder', after: ['first'] },
        { name: 'first', handler: 'geocoder' },
      ],
    })
  ).toBe('23514')
  expect(
    await pipeline('twice', {
      steps: [
        { name: 'one', handler: 'geocoder' },
        { name: 'one', handler: 'geocoder' },
      ],
    })
  ).toBe('23514')
  expect(await pipeline('nobody', { steps: [{ name: 'one', handler: 'nobody' }] })).toBe('23514')
  expect(await pipeline('none', { steps: [] })).toBe('23514')
  expect(
    await pipeline('given', {
      steps: [
        { name: 'one', handler: 'geocoder', input: { rows: 'two' } },
        { name: 'two', handler: 'geocoder' },
      ],
    })
  ).toBe('23514')
  expect((await pipelines(made)).map((one) => one.name)).toEqual(['handoff', 'nightly'])
})

test('a step is queued for a handler the one who finished before it may not see', async () => {
  const run = await enqueue(await w.as(admin), 'handoff', { day: '2026-01-03' })
  const ended = await work(await w.as(extractor), {
    handler: 'extractor',
    run: async () => ({ rows: [] }),
  })
  expect(ended.map((one) => one.outcome)).toEqual(['done'])
  // The step after it is for a handler whose runner this worker is not in. It is queued all the
  // same, with the attempts that handler was made with, and this worker is given none of it.
  expect(await claimJobs(await w.as(extractor), 'loader')).toEqual([])
  const made = await w.as(admin)
  const load = (await jobsOfRun(made, run)).find((one) => one.step === 'load')
  expect([load?.state, load?.handler, load?.max_attempts]).toEqual(['queued', 'loader', 5])
  // The one who may run it claims it.
  const [claimed] = await claimJobs(await w.as(loader), 'loader')
  expect(claimed?.id).toBe(load?.id)
})

test('a run is started once under a key, and its first step waits in the queue', async () => {
  const made = await w.as(admin)
  const run = await enqueue(made, 'nightly', { day: '2026-01-01' }, 'nightly-2026-01-01')
  expect(await enqueue(made, 'nightly', { day: '2026-01-01' }, 'nightly-2026-01-01')).toBe(run)
  // A run with no key of its own is a new run each time.
  expect(await enqueue(made, 'nightly', { day: '2026-01-01' })).not.toBe(run)
  const started = (await pipelineRuns(made)).filter((one) => one.pipeline === 'nightly')
  expect(started).toHaveLength(2)
  expect(started.find((one) => one.id === run)?.key).toBe('nightly-2026-01-01')
  // Only the step that comes after nothing is queued: the rest wait on it.
  const jobs = await jobsOfRun(made, run)
  expect(jobs.map((job) => [job.step, job.handler, job.state, job.attempts, job.payload])).toEqual([
    ['extract', 'extractor', 'queued', 0, { day: '2026-01-01' }],
  ])
})

test('a handler claims a step, finishes it, and the next step is given what it named', async () => {
  const run = await enqueue(await w.as(admin), 'nightly', { day: '2026-01-02' })
  const ended = await work(await w.as(extractor), {
    handler: 'extractor',
    run: async (job) => {
      expect(job.payload).toEqual({ day: '2026-01-02' })
      return { rows: [{ id: 1 }, { id: 2 }], count: 2 }
    },
  })
  expect(ended).toEqual([{ job: expect.any(String), step: 'extract', outcome: 'done' }])
  const made = await w.as(admin)
  const jobs = await jobsOfRun(made, run)
  const extract = jobs.find((job) => job.step === 'extract')
  const geocode = jobs.find((job) => job.step === 'geocode')
  expect(extract?.state).toBe('done')
  expect(extract?.result).toEqual({ rows: [{ id: 1 }, { id: 2 }], count: 2 })
  expect(extract?.claimed_by).toBeNull()
  // What the step said it is given: the part of the result at a path, and the whole result.
  expect(geocode?.state).toBe('queued')
  expect(geocode?.payload).toEqual({
    rows: [{ id: 1 }, { id: 2 }],
    all: { rows: [{ id: 1 }, { id: 2 }], count: 2 },
  })
  // What the attempt of it says.
  const attempts = await jobAttempts(made)
  expect(
    attempts.map((attempt) => [attempt.step, attempt.attempt, attempt.status, attempt.claimed_by])
  ).toEqual([['extract', 1, 'done', extractor]])
  expect(attempts[0]?.ended_at).not.toBeNull()
})

test('a step that fails is tried again, and is dead when its attempts are spent', async () => {
  const run = await enqueue(await w.as(admin), 'nightly', {})
  const [job] = await claimJobs(await w.as(extractor), 'extractor')
  expect(job?.attempts).toBe(1)
  expect(
    await finishJob(await w.as(extractor), job!.id, 'failed', undefined, 'the source was not there')
  ).toBe('queued')
  // It waits before it may be claimed again, so nothing is handed out at once, and a handler
  // may not hurry its own retry.
  expect(await claimJobs(await w.as(extractor), 'extractor')).toEqual([])
  expect(
    await refused(extractor, `UPDATE platform.job_queue SET run_after = now() WHERE id = $1`, [
      job!.id,
    ])
  ).toBe('23514')
  // An operator may make it due.
  await (await w.as(admin)).query(`UPDATE platform.job_queue SET run_after = now() WHERE id = $1`, [
    job!.id,
  ])
  const [again] = await claimJobs(await w.as(extractor), 'extractor')
  expect(again?.id).toBe(job!.id)
  expect(again?.attempts).toBe(2)
  expect(
    await finishJob(
      await w.as(extractor),
      job!.id,
      'failed',
      undefined,
      'the source was still not there'
    )
  ).toBe('dead')
  const made = await w.as(admin)
  const dead = (await jobsOfRun(made, run)).find((one) => one.step === 'extract')
  expect([dead?.state, dead?.attempts, dead?.error]).toEqual([
    'dead',
    2,
    'the source was still not there',
  ])
  const attempts = (await jobAttempts(made)).sort((one, other) => one.attempt - other.attempt)
  expect(attempts.map((attempt) => [attempt.attempt, attempt.status, attempt.message])).toEqual([
    [1, 'failed', 'the source was not there'],
    [2, 'failed', 'the source was still not there'],
  ])
})

test('a job is what it was made, and a job that has ended is ended', async () => {
  const run = await enqueue(await w.as(admin), 'nightly', {})
  const [job] = await claimJobs(await w.as(extractor), 'extractor')
  expect(await finishJob(await w.as(extractor), job!.id, 'done', { rows: [] })).toBe('done')
  // The one who started the run may prune its jobs, and change nothing else of them.
  expect(
    await refused(admin, `UPDATE platform.job_queue SET step = 'other' WHERE id = $1`, [job!.id])
  ).toBe('23514')
  expect(
    await refused(admin, `UPDATE platform.job_queue SET state = 'queued' WHERE id = $1`, [job!.id])
  ).toBe('23514')
  // A job is finished only from where it was claimed, and the step after this one is waiting.
  const waiting = (await jobsOfRun(await w.as(admin), run)).find((one) => one.step === 'geocode')
  expect(
    await refused(geocoder, `UPDATE platform.job_queue SET state = 'done' WHERE id = $1`, [
      waiting!.id,
    ])
  ).toBe('23514')
  expect((await jobsOfRun(await w.as(admin), run)).map((one) => one.state)).toEqual([
    'done',
    'queued',
  ])
})

test('a claim that runs out may be taken by another, and the first holder is refused', async () => {
  const run = await enqueue(await w.as(admin), 'nightly', {})
  const [job] = await claimJobs(await w.as(extractor), 'extractor', 1, '0 seconds')
  // Another member of the runner group takes the job whose claim has run out.
  const [taken] = await claimJobs(await w.as(geocoder), 'extractor')
  expect([taken?.id, taken?.claimed_by, taken?.attempts]).toEqual([job!.id, geocoder, 2])
  expect(await heartbeatJob(await w.as(extractor), job!.id)).toBe(false)
  expect(await refused(extractor, `SELECT platform.finish_job($1, 'done')`, [job!.id])).toBe(
    'P0002'
  )
  // The attempt the first holder left is ended by whoever took the job.
  const attempts = (await jobAttempts(await w.as(admin))).sort(
    (one, other) => one.attempt - other.attempt
  )
  expect(
    attempts.map((attempt) => [
      attempt.attempt,
      attempt.status,
      attempt.claimed_by,
      attempt.message,
    ])
  ).toEqual([
    [1, 'failed', extractor, 'Its claim ran out before the job was finished.'],
    [2, 'running', geocoder, null],
  ])
  // Nothing is queued after it: a step waits for the one before it to be done.
  expect((await jobsOfRun(await w.as(admin), run)).map((one) => one.step)).toEqual(['extract'])
})

test('a person who may run nothing is shown nothing, claims nothing and starts nothing', async () => {
  await enqueue(await w.as(admin), 'nightly', {})
  const person = await w.as(alice)
  expect(await handlers(person)).toEqual([])
  expect(await pipelines(person)).toEqual([])
  expect(await pipelineRuns(person)).toEqual([])
  expect(await queuedJobs(person)).toEqual([])
  expect(await jobAttempts(person)).toEqual([])
  expect(await claimJobs(person, 'extractor')).toEqual([])
  let state: string | undefined
  try {
    await enqueue(person, 'nightly')
  } catch (error) {
    state = sqlState(error)
  }
  expect(state).toBe('P0002')
  // Nor may they make a job of a run they may not see.
  const started = (
    await (await w.as(admin)).query<{ id: string }>(`SELECT id FROM platform.pipeline_runs LIMIT 1`)
  ).rows[0]!
  expect(
    await refused(
      alice,
      `INSERT INTO platform.job_queue (run, pipeline, step, handler) VALUES ($1, 'nightly', 'mine', 'geocoder')`,
      [started.id]
    )
  ).toBe('42501')
})
