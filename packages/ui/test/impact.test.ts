import { describe, expect, test } from 'bun:test'
import { impactOf, named, saidOf } from '../src/workflow/impact.ts'
import type { WorkflowModel, WorkflowNode } from '../src/workflow/model.ts'

/**
 * What a change to a step of a workflow touches, in the words the review of it shows above
 * its statements. None of this opens a database: a flow is a reading of the graph, and this
 * is a reading of it.
 */

const node = (over: Partial<WorkflowNode> & Pick<WorkflowNode, 'id' | 'kind'>): WorkflowNode => ({
  title: over.name ?? over.id,
  name: over.id,
  schema: 'app',
  detail: 'thing',
  owner: 'ada',
  facts: [],
  definition: null,
  comment: null,
  takes: null,
  gives: null,
  system: false,
  can: { alter: true, run: true },
  opaque: false,
  status: null,
  ...over,
})

const people = node({ id: 'relation:app.people', kind: 'relation', title: 'people' })
const refresh = node({
  id: 'routine:app.refresh',
  kind: 'routine',
  title: 'refresh',
  name: 'app.refresh()',
})
const touch = node({
  id: 'routine:app.touch',
  kind: 'routine',
  title: 'touch',
  name: 'app.touch()',
})
const alone = node({
  id: 'routine:app.alone',
  kind: 'routine',
  title: 'alone',
  name: 'app.alone()',
})
const nightly = node({ id: 'job:1', kind: 'job', title: 'nightly', schema: null })
const stamp = node({ id: 'trigger:app.people:stamp', kind: 'trigger', title: 'stamp' })
const tidy = node({ id: 'trigger:app.people:tidy', kind: 'trigger', title: 'tidy' })

const edge = (from: WorkflowNode, to: WorkflowNode, kind: string) => ({
  id: `${from.id}->${to.id}:${kind}`,
  from: from.id,
  to: to.id,
  kind,
  source: 'recorded' as const,
})

/**
 * Two starts over one table: the job runs `refresh`, which writes the table; the trigger
 * `stamp` fires on the table and calls `touch`, which nothing else calls; the trigger `tidy`
 * calls `refresh` too. `alone` is started by nothing.
 */
const model: WorkflowModel = {
  nodes: [people, refresh, touch, alone, nightly, stamp, tidy],
  edges: [
    edge(nightly, refresh, 'calls'),
    edge(tidy, refresh, 'calls'),
    edge(refresh, people, 'writes'),
    edge(stamp, people, 'fires'),
    edge(stamp, touch, 'calls'),
  ],
}

const titles = (nodes: WorkflowNode[]) => nodes.map((one) => one.title)

describe('what depends on a step', () => {
  test('what follows it is everything it leads to, itself left out', () => {
    expect(titles(impactOf(model, nightly.id).follows)).toEqual(['refresh', 'people'])
    expect(titles(impactOf(model, people.id).follows)).toEqual([])
    // A step that is not in the model has nothing depending on it.
    expect(impactOf(model, 'no such node')).toEqual({ follows: [], flows: [], left: [] })
  })

  test('the flows it is a step of are those that lead to it', () => {
    const flows = impactOf(model, refresh.id).flows.map((flow) => flow.root.title)
    expect(flows).toEqual(['nightly', 'tidy', 'alone'].filter((one) => one !== 'alone'))
    // A start is a step of its own flow.
    expect(impactOf(model, stamp.id).flows.map((flow) => flow.root.id)).toContain(stamp.id)
  })

  test('what it alone starts is what no other start leads to', () => {
    // `touch` is called by `stamp` and by nothing else; `refresh` is called by the job too.
    expect(titles(impactOf(model, stamp.id).left)).toEqual(['touch'])
    expect(titles(impactOf(model, nightly.id).left)).toEqual([])
    // A step that starts nothing by itself leaves nothing unstarted.
    expect(impactOf(model, refresh.id).left).toEqual([])
  })
})

describe('what a change to a step says before it runs', () => {
  test('a start that is switched off says what follows it and what it alone starts', () => {
    expect(saidOf(model, stamp, true)).toEqual([
      '2 steps follow it: people and touch.',
      'After this, nothing is known to start touch.',
    ])
    // Nothing is said of what is left where another start leads to it as well.
    expect(saidOf(model, nightly, true)).toEqual(['2 steps follow it: refresh and people.'])
  })

  test('a step that is not a start says which flows it is of', () => {
    expect(saidOf(model, touch)).toEqual([
      'Nothing follows it.',
      'It is a step of the flow stamp, which starts by itself.',
    ])
    expect(saidOf(model, refresh)).toEqual([
      '1 step follows it: people.',
      'It is a step of 2 flows that start by themselves: nightly and tidy.',
    ])
  })

  test('what nothing leads to is said to have nothing following it', () => {
    expect(saidOf(model, alone)).toEqual(['Nothing follows it.'])
    expect(saidOf(model, people, true)).toEqual([
      'Nothing follows it.',
      'It is a step of 2 flows that start by themselves: nightly and tidy.',
    ])
  })

  test('a few things are named in a line, and the rest are counted', () => {
    expect(named([people, refresh])).toBe('people and refresh')
    expect(named([people, refresh, touch])).toBe('people, refresh and touch')
    expect(named([people, refresh, touch, alone, nightly])).toBe(
      'people, refresh, touch and 2 more'
    )
    expect(named([])).toBe('')
  })
})
