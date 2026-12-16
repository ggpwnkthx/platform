/**
 * The statements a pipeline and a handler are made, changed and taken away with, and the
 * statement that starts a run: what each holds, and that a change is made under the version
 * the reader saw.
 */
import { describe, expect, test } from 'bun:test'
import {
  enqueueStatement,
  handlerRemoveStatement,
  handlerStatement,
  handlerUpdateStatement,
  pipelineRemoveStatement,
  pipelineStatement,
  pipelineUpdateStatement,
} from '../src/sql/pipelines.ts'

const definition = {
  steps: [
    { name: 'extract', handler: 'extractor' },
    { name: 'geocode', handler: 'geocoder', after: ['extract'] },
  ],
}

describe('the statements a pipeline is written with', () => {
  test('a pipeline is made with its name, its notes, whom it is shared with and its steps', () => {
    const { sql, parameters } = pipelineStatement({
      name: 'nightly',
      notes: 'What the day sold.',
      shared_with: 'planners',
      definition,
    })
    expect(sql).toContain('INSERT INTO platform.pipelines')
    expect(sql).toContain('RETURNING id')
    expect(parameters).toEqual([
      'nightly',
      'What the day sold.',
      'planners',
      JSON.stringify(definition),
    ])
  })

  test('what is left out is nothing: no notes, and nobody it is shared with', () => {
    const { parameters } = pipelineStatement({ name: 'blank', definition: { steps: [] } })
    expect(parameters).toEqual(['blank', null, null, '{"steps":[]}'])
  })

  test('a change is made under the version the reader saw, and so is a removal', () => {
    const changed = pipelineUpdateStatement('e4d1', 3, { name: 'nightly', definition })
    expect(changed.sql).toContain('UPDATE platform.pipelines')
    expect(changed.parameters.slice(-2)).toEqual(['e4d1', 3])
    const removed = pipelineRemoveStatement('e4d1', 3)
    expect(removed.sql).toContain('DELETE FROM platform.pipelines')
    expect(removed.parameters).toEqual(['e4d1', 3])
  })
})

describe('the statements a handler is written with', () => {
  test('a handler is registered with its name, its runner, its lease, its attempts and its notes', () => {
    const { sql, parameters } = handlerStatement({
      name: 'geocoder',
      runner: 'platform_handlers',
      lease: '10 minutes',
      attempts: 5,
      notes: 'Looks a place up.',
    })
    expect(sql).toContain('INSERT INTO platform.handlers')
    expect(sql).toContain('$3::interval')
    expect(parameters).toEqual([
      'geocoder',
      'platform_handlers',
      '10 minutes',
      5,
      'Looks a place up.',
    ])
  })

  test('what is left out is the lease and attempts the table itself would give', () => {
    const { parameters } = handlerStatement({ name: 'loader', runner: 'loaders' })
    expect(parameters).toEqual(['loader', 'loaders', '5 minutes', 3, null])
  })

  test('a change is made under the version the reader saw, and so is a removal', () => {
    const changed = handlerUpdateStatement('b7c2', 2, { name: 'loader', runner: 'loaders' })
    expect(changed.sql).toContain('UPDATE platform.handlers')
    expect(changed.parameters.slice(-2)).toEqual(['b7c2', 2])
    expect(handlerRemoveStatement('b7c2', 2).parameters).toEqual(['b7c2', 2])
  })
})

describe('the statement that starts a run', () => {
  test('a run is started with the pipeline, what it is given and the name it is started under', () => {
    const { sql, parameters } = enqueueStatement(
      'nightly',
      { day: '2026-01-01' },
      'nightly-2026-01-01'
    )
    expect(sql).toContain('platform.enqueue')
    expect(parameters).toEqual(['nightly', '{"day":"2026-01-01"}', 'nightly-2026-01-01'])
  })

  test('a run with nothing given and no name of its own is started with an empty object and no key', () => {
    expect(enqueueStatement('nightly').parameters).toEqual(['nightly', '{}', null])
  })
})
