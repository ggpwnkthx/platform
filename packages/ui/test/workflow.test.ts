import { describe, expect, test } from 'bun:test'
import type { Catalog, Identity, Scheduler } from '@platform/core'
import { statementOf, type Statements } from '../src/change/run.ts'
import type { Signed } from '../src/session/session.ts'
import { addToPublicationStatements, publicationStatements } from '../src/workflow/actions.ts'
import { type BuildContext, buildOf, builds, buildsAfter, wireOf } from '../src/workflow/build.ts'
import { gapsOf } from '../src/workflow/gaps.ts'
import {
  flowOf,
  flowsOf,
  linksOf,
  shownOf,
  startsOf,
  whenOf,
  workflowOf,
  type WorkflowModel,
  type WorkflowNode,
} from '../src/workflow/model.ts'

/**
 * Building a workflow: what each build comes to as statements, what wiring two cards of
 * the graph makes, and what a workflow is said to be short of. None of this opens a
 * database: it is the interface's own doing, and PostgreSQL is the judge of the rest.
 */

const identity: Identity = {
  username: 'ada',
  effective_role: 'ada',
  database: 'platform',
  platform_version: null,
  server_version: '18.0',
  can_create_schema: true,
  is_operator: false,
  admits: [],
}

const routine = (name: string, kind: string, returns: string | null, can_execute = true) => ({
  schema: 'app',
  name,
  signature: `app.${name}()`,
  arguments: '',
  returns,
  kind,
  language: 'sql',
  security_definer: false,
  volatility: 'volatile',
  owner: 'ada',
  comment: null,
  body: 'SELECT 1',
  can_execute,
  can_alter: true,
})

const catalogOf = () =>
  ({
    schemas: [
      {
        name: 'app',
        owner: 'ada',
        kind: 'user',
        can_create: true,
        can_alter: true,
        can_grant: true,
      },
      {
        name: 'platform',
        owner: 'ada',
        kind: 'system',
        can_create: false,
        can_alter: false,
        can_grant: false,
      },
    ],
    tables: [
      {
        schema: 'app',
        name: 'people',
        kind: 'r',
        rls: true,
        force_rls: false,
        owner: 'ada',
        comment: null,
        system: false,
        can_select: true,
        can_insert: true,
        can_update: true,
        can_delete: true,
        can_truncate: false,
        keeps_versions: false,
        can_alter: true,
        can_grant: true,
      },
      {
        schema: 'app',
        name: 'secrets',
        kind: 'r',
        rls: true,
        force_rls: false,
        owner: 'someone',
        comment: null,
        system: false,
        can_select: false,
        can_insert: false,
        can_update: false,
        can_delete: false,
        can_truncate: false,
        keeps_versions: false,
        can_alter: false,
        can_grant: false,
      },
    ],
    routines: [
      routine('refresh', 'procedure', null),
      routine('touch', 'function', 'trigger'),
      routine('hidden', 'function', 'void', false),
    ],
    triggers: [],
  }) as unknown as Catalog

const schedulerOf = (commands: string[] = []): Scheduler => ({
  installed: true,
  readable: true,
  refused: null,
  jobs: commands.map((command, jobid) => ({
    jobid,
    name: `job ${jobid}`,
    schedule: '17 3 * * *',
    command,
    username: 'ada',
    active: true,
  })),
  runs: [],
})

const contextOf = (scheduler = schedulerOf()): BuildContext => ({
  signed: { identity, catalog: catalogOf(), presentations: {} } as unknown as Signed,
  scheduler,
})

/** The SQL of a change, as the dialog shows it before it runs. */
const sqlOf = (statements: Statements) => statements.map((one) => statementOf(one).sql)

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

const relation = node({
  id: 'relation:app.people',
  kind: 'relation',
  name: 'app.people',
  title: 'people',
})
const procedure = node({
  id: 'routine:app.refresh',
  kind: 'routine',
  name: 'app.refresh()',
  title: 'refresh',
})
const table = (name: string) => ({ schema: 'app', name })

describe('what a build comes to', () => {
  test('a publication carries the tables and operations it was given', () => {
    expect(
      sqlOf(publicationStatements('weekly', [table('people'), table('places')], ['insert']))
    ).toEqual([
      `CREATE PUBLICATION "weekly" FOR TABLE "app"."people", "app"."places" WITH (publish = 'insert');`,
    ])
    // A publication of nothing is refused before PostgreSQL is asked.
    expect(() => publicationStatements('weekly', [], [])).toThrow('Choose at least one table')
    expect(sqlOf(addToPublicationStatements('weekly', 'app', 'people'))).toEqual([
      'ALTER PUBLICATION "weekly" ADD TABLE "app"."people";',
    ])
  })

  test('a job is the scheduler’s own function, with its values shown', () => {
    const job = buildOf('job')!
    expect(job.may!(contextOf())).toBe(true)
    // No scheduler, no job: the build is not offered.
    expect(job.may!(contextOf({ ...schedulerOf(), installed: false }))).toBe(false)
    const statements = job.statements(
      { name: 'nightly', schedule: '17 3 * * *', command: 'CALL app.refresh()' },
      contextOf()
    )
    expect(sqlOf(statements)).toEqual(['SELECT cron.schedule($1, $2, $3)'])
    expect(statementOf(statements[0]!).parameters).toEqual([
      'nightly',
      '17 3 * * *',
      'CALL app.refresh()',
    ])
  })

  test('a trigger is PostgreSQL’s own DDL, on a table the reader may alter', () => {
    const trigger = buildOf('trigger')!
    expect(
      sqlOf(
        trigger.statements(
          {
            table: 'app.people',
            name: 'touch',
            timing: 'BEFORE',
            events: ['INSERT', 'UPDATE'],
            row: true,
            function: 'app.touch()',
          },
          contextOf()
        )
      )
    ).toEqual([
      'CREATE TRIGGER "touch" BEFORE INSERT OR UPDATE ON "app"."people" FOR EACH ROW EXECUTE FUNCTION app.touch();',
    ])
    // A table the reader may not alter is refused here, rather than by PostgreSQL.
    expect(() =>
      trigger.statements({ ...trigger.draft, table: 'app.secrets', name: 'touch' }, contextOf())
    ).toThrow('Choose a table you may alter')
  })

  test('a routine and a view are the reader’s own SQL', () => {
    const routineBuild = buildOf('routine')!
    expect(
      sqlOf(
        routineBuild.statements(
          {
            schema: 'app',
            name: 'count_people',
            kind: 'function',
            arguments: '',
            returns: 'integer',
            language: 'sql',
            body: 'SELECT count(*) FROM app.people',
            volatility: 'stable',
            definer: false,
          },
          contextOf()
        )
      )
    ).toEqual([
      'CREATE FUNCTION "app"."count_people"() RETURNS integer LANGUAGE sql STABLE AS $body$\nSELECT count(*) FROM app.people\n$body$;',
    ])
    const view = buildOf('view')!
    expect(
      sqlOf(
        view.statements(
          {
            schema: 'app',
            name: 'everyone',
            query: 'SELECT * FROM app.people',
            materialized: false,
            invoker: true,
          },
          contextOf()
        )
      )
    ).toEqual([
      'CREATE VIEW "app"."everyone" WITH (security_invoker = true) AS SELECT * FROM app.people;',
    ])
  })

  test('a declaration is one row of platform.workflow_edges, and knows what it points at', () => {
    const declaration = buildOf('declaration')!
    const statements = declaration.statements(
      { routine: 'app.refresh()', target: 'app.touch()', kind: 'calls', note: '' },
      contextOf()
    )
    expect(statementOf(statements[0]!).parameters).toEqual([
      'app.refresh()',
      'routine',
      'app.touch()',
      'calls',
      null,
    ])
  })

  test('every build is offered, and each says what it makes', () => {
    expect(builds.map((one) => one.noun)).toEqual([
      'job',
      'trigger',
      'routine',
      'view',
      'publication',
      'declaration',
    ])
    for (const one of builds) {
      expect(one.title.length).toBeGreaterThan(0)
      expect(one.note.length).toBeGreaterThan(0)
      expect(one.form(contextOf()).schema.type).toBe('object')
    }
  })
})

describe('what wiring two cards makes', () => {
  test('a routine drawn to a relation or a routine is a declaration', () => {
    expect(wireOf(procedure, relation)).toMatchObject({
      build: { noun: 'declaration' },
      draft: { routine: 'app.refresh()', target: 'app.people', kind: 'reads' },
    })
    expect(
      wireOf(procedure, node({ id: 'routine:app.touch', kind: 'routine', name: 'app.touch()' }))
    ).toMatchObject({
      draft: { target: 'app.touch()', kind: 'calls' },
    })
  })

  test('a table drawn to a routine is a trigger that fires it', () => {
    expect(
      wireOf(
        relation,
        node({ id: 'routine:app.touch', kind: 'routine', name: 'app.touch()', title: 'touch' })
      )
    ).toMatchObject({
      build: { noun: 'trigger' },
      draft: { table: 'app.people', function: 'app.touch()', name: 'people_touch' },
    })
  })

  test('a table drawn to a publication is one statement', () => {
    const made = wireOf(
      relation,
      node({ id: 'publication:weekly', kind: 'publication', name: 'weekly', schema: null })
    )
    expect(made?.build).toBeUndefined()
    expect(sqlOf(made?.statements ?? [])).toEqual([
      'ALTER PUBLICATION "weekly" ADD TABLE "app"."people";',
    ])
  })

  test('a pair that means nothing makes nothing', () => {
    expect(
      wireOf(relation, node({ id: 'relation:app.places', kind: 'relation', name: 'app.places' }))
    ).toBeNull()
    expect(
      wireOf(procedure, node({ id: 'job:1', kind: 'job', name: 'nightly', schema: null }))
    ).toBeNull()
    // Nor where the reader may not alter the table, nor where a node is the platform's own.
    expect(wireOf({ ...relation, can: { alter: false, run: true } }, procedure)).toBeNull()
    expect(wireOf({ ...relation, system: true }, procedure)).toBeNull()
  })
})

describe('what a workflow is short of', () => {
  const model: WorkflowModel = {
    nodes: [
      relation,
      procedure,
      node({ id: 'routine:app.touch', kind: 'routine', name: 'app.touch()', title: 'touch' }),
    ],
    edges: [],
  }

  test('a procedure no job runs, and a trigger function no trigger calls, are offered', () => {
    const gaps = gapsOf(contextOf(), model)
    expect(gaps.map((gap) => gap.id)).toEqual([
      'job:app.refresh()',
      'trigger:app.touch()',
      'declaration:app.refresh()',
      'declaration:app.touch()',
    ])
    // Each says which node it is short of, so that it is offered where that node is.
    expect(gaps.map((gap) => gap.node)).toEqual([
      'routine:app.refresh',
      'routine:app.touch',
      'routine:app.refresh',
      'routine:app.touch',
    ])
    expect(gaps[0]?.request).toMatchObject({
      build: { noun: 'job' },
      draft: { name: 'refresh', command: 'CALL app.refresh()' },
    })
    expect(gaps.find((gap) => gap.id === 'trigger:app.touch()')?.request).toMatchObject({
      build: { noun: 'trigger' },
      draft: { function: 'app.touch()' },
    })
  })

  test('what is wired already is not offered again', () => {
    const wired: WorkflowModel = {
      nodes: model.nodes,
      edges: [
        { id: 'one', from: 'job:1', to: 'routine:app.refresh', kind: 'calls', source: 'recorded' },
        {
          id: 'two',
          from: 'trigger:app.people:touch',
          to: 'routine:app.touch',
          kind: 'calls',
          source: 'recorded',
        },
        {
          id: 'three',
          from: 'routine:app.refresh',
          to: 'relation:app.people',
          kind: 'writes',
          source: 'declared',
        },
      ],
    }
    const scheduler = schedulerOf(['CALL app.refresh()'])
    expect(gapsOf(contextOf(scheduler), wired).map((gap) => gap.id)).toEqual([])
  })

  test('nothing is offered that the reader may not make', () => {
    // No scheduler: no job is offered, and the rest is.
    const none: Scheduler = { installed: false, readable: false, refused: null, jobs: [], runs: [] }
    expect(gapsOf(contextOf(none), model).map((gap) => gap.id)).not.toContain('job:app.refresh()')
    // A routine the reader may not run is not theirs to declare anything for.
    const context = contextOf()
    const hidden: WorkflowModel = {
      nodes: [
        ...model.nodes,
        node({ id: 'routine:app.hidden', kind: 'routine', name: 'app.hidden()' }),
      ],
      edges: [],
    }
    expect(gapsOf(context, hidden).map((gap) => gap.id)).not.toContain('declaration:app.hidden()')
  })
})

describe('what a flow is', () => {
  const job = node({
    id: 'job:1',
    kind: 'job',
    name: 'nightly',
    schema: null,
    facts: ['17 3 * * *'],
  })
  const trigger = node({
    id: 'trigger:app.people:stamp',
    kind: 'trigger',
    name: 'app.people: stamp',
    title: 'stamp',
    definition: 'CREATE TRIGGER stamp BEFORE INSERT ON app.people FOR EACH ROW EXECUTE',
    facts: ['on people'],
  })
  const touch = node({
    id: 'routine:app.touch',
    kind: 'routine',
    name: 'app.touch()',
    title: 'touch',
    detail: 'function',
    gives: 'trigger',
  })
  const alone = node({
    id: 'routine:app.alone',
    kind: 'routine',
    name: 'app.alone()',
    title: 'alone',
  })
  const model: WorkflowModel = {
    nodes: [relation, procedure, job, trigger, touch, alone],
    edges: [
      { id: 'a', from: job.id, to: procedure.id, kind: 'calls', source: 'parsed' },
      { id: 'b', from: trigger.id, to: relation.id, kind: 'fires', source: 'recorded' },
      { id: 'c', from: trigger.id, to: touch.id, kind: 'calls', source: 'recorded' },
      // A routine and a table that lead to each other: a flow of them has no end.
      { id: 'd', from: procedure.id, to: relation.id, kind: 'writes', source: 'declared' },
      { id: 'e', from: relation.id, to: procedure.id, kind: 'reads', source: 'parsed' },
    ],
  }
  const ids = (flow: { model: WorkflowModel }) => flow.model.nodes.map((one) => one.id)

  test('a flow is what starts it and everything that follows', () => {
    const flow = flowOf(model, job.id)!
    expect(ids(flow)).toEqual([relation.id, procedure.id, job.id])
    expect(flow.steps).toBe(2)
    expect(flow.started).toBe(true)
    expect(flowOf(model, 'no such node')).toBeNull()
  })

  test('what starts by itself comes first, and then what nothing starts', () => {
    const flows = flowsOf(model)
    expect(flows.map((flow) => flow.root.id)).toEqual([job.id, trigger.id, alone.id])
    expect(flows.map((flow) => flow.started)).toEqual([true, true, false])
    // A routine a trigger fires is part of that flow, and is not a flow of its own.
    expect(ids(flows[1]!)).toEqual([relation.id, procedure.id, trigger.id, touch.id])
    expect(ids(flows[2]!)).toEqual([alone.id])
  })

  test('a flow says when it starts, in words', () => {
    expect(startsOf(job)).toBe('at 17 3 * * *')
    expect(startsOf(trigger)).toBe('before insert on people')
    expect(startsOf(alone)).toBe('nothing starts it')
  })
})

describe('what may follow a step of a flow', () => {
  const procedureNode = node({
    id: 'routine:app.refresh',
    kind: 'routine',
    name: 'app.refresh()',
    title: 'refresh',
    detail: 'procedure',
  })
  const tableNode = node({
    id: 'relation:app.people',
    kind: 'relation',
    name: 'app.people',
    title: 'people',
    detail: 'table',
  })
  const jobNode = node({ id: 'job:1', kind: 'job', name: 'nightly', schema: null })
  const nouns = (node: WorkflowNode, context = contextOf()) =>
    buildsAfter(node, context).map((one) => one.build.noun)

  test('a table may be fired on, read by a view, carried and used by a routine', () => {
    expect(nouns(tableNode)).toEqual(['trigger', 'routine', 'view', 'publication'])
    const view = buildsAfter(tableNode, contextOf()).find((one) => one.build.noun === 'view')
    expect(view?.draft).toEqual({ query: 'SELECT * FROM app.people' })
  })

  test('a procedure may be scheduled, and a routine may be linked to what it uses', () => {
    expect(nouns(procedureNode)).toEqual(['job', 'routine', 'declaration'])
    expect(buildsAfter(procedureNode, contextOf())[0]?.draft).toEqual({
      name: 'refresh',
      command: 'CALL app.refresh()',
    })
  })

  test('a job starts a flow, and nothing follows it', () => {
    expect(nouns(jobNode)).toEqual([])
  })

  test('what the reader may not make is not offered, and neither is the platform’s own', () => {
    const none: Scheduler = { installed: false, readable: false, refused: null, jobs: [], runs: [] }
    expect(nouns(procedureNode, contextOf(none))).not.toContain('job')
    expect(nouns({ ...tableNode, system: true })).toEqual([])
    // A table the reader may not alter is not theirs to put a trigger or a publication on.
    expect(nouns({ ...tableNode, can: { alter: false, run: true } })).toEqual(['routine', 'view'])
  })
})

describe('what is drawn of a workflow', () => {
  const view = node({ id: 'relation:app.names', kind: 'relation', title: 'names', detail: 'view' })
  const alone = node({ id: 'relation:app.alone', kind: 'relation', title: 'alone' })
  const fired = node({ id: 'trigger:app.people:stamp', kind: 'trigger', title: 'stamp' })
  const model: WorkflowModel = {
    nodes: [relation, view, alone, fired],
    edges: [
      { id: 'a', from: view.id, to: relation.id, kind: 'reads', source: 'recorded' },
      { id: 'b', from: fired.id, to: relation.id, kind: 'fires', source: 'recorded' },
    ],
  }
  const ids = (shown: WorkflowModel) => shown.nodes.map((one) => one.id)

  test('what touches nothing is left out until everything is asked for', () => {
    expect(ids(shownOf(model, { query: '', all: false }))).toEqual([relation.id, view.id, fired.id])
    expect(shownOf(model, { query: '', all: true })).toBe(model)
  })

  test('a name draws what is named so and what it touches, wired or not', () => {
    const named = shownOf(model, { query: ' NAMES ', all: false })
    expect(ids(named)).toEqual([relation.id, view.id])
    expect(named.edges.map((edge) => edge.id)).toEqual(['a'])
    expect(ids(shownOf(model, { query: 'alone', all: false }))).toEqual([alone.id])
    expect(ids(shownOf(model, { query: 'no such thing', all: true }))).toEqual([])
  })

  test('an edge is said from the side of the node that is read', () => {
    expect(linksOf(model, view.id).map((link) => `${link.how} ${link.other.title}`)).toEqual([
      'reads people',
    ])
    expect(linksOf(model, relation.id).map((link) => `${link.how} ${link.other.title}`)).toEqual([
      'read by names',
      'fires stamp',
    ])
    expect(linksOf(model, fired.id).map((link) => link.how)).toEqual(['fires on'])
    expect(linksOf(model, alone.id)).toEqual([])
  })
  test('a link says which way it goes: what a thing uses, and what uses it', () => {
    expect(linksOf(model, view.id).map((link) => link.out)).toEqual([true])
    expect(linksOf(model, relation.id).map((link) => link.out)).toEqual([false, false])
  })

  test('a schema draws what is in it and what that touches', () => {
    const far = node({ id: 'relation:far.copy', kind: 'relation', title: 'copy', schema: 'far' })
    const lone = node({ id: 'relation:far.lone', kind: 'relation', title: 'lone', schema: 'far' })
    const wider: WorkflowModel = {
      nodes: [...model.nodes, far, lone],
      edges: [
        ...model.edges,
        { id: 'c', from: far.id, to: relation.id, kind: 'reads', source: 'recorded' },
      ],
    }
    // What is in the schema and wired, and the table of another schema it reads.
    expect(ids(shownOf(wider, { query: '', all: false, schema: 'far' }))).toEqual([
      relation.id,
      far.id,
    ])
    // Everything of the schema when everything is asked for, and still nothing else.
    expect(ids(shownOf(wider, { query: '', all: true, schema: 'far' }))).toEqual([
      relation.id,
      far.id,
      lone.id,
    ])
    expect(ids(shownOf(wider, { query: 'lone', all: false, schema: 'far' }))).toEqual([lone.id])
  })

  test('when a trigger fires is read from its definition', () => {
    expect(
      whenOf('CREATE TRIGGER stamp BEFORE INSERT OR UPDATE ON app.people FOR EACH ROW EXECUTE')
    ).toBe('before insert or update')
    expect(whenOf('CREATE CONSTRAINT TRIGGER t AFTER DELETE ON app.people')).toBe('after delete')
    expect(whenOf(null)).toBe('')
  })

  test('two triggers of one name, on two tables, each keep their own edges', () => {
    const catalog = {
      ...catalogOf(),
      views: [],
      triggers: ['people', 'secrets'].map((table) => ({
        schema: 'app',
        table,
        name: 'stamp',
        definition: '',
        function: 'app.touch()',
        enabled: true,
      })),
    } as unknown as Catalog
    const edge = (to_kind: string, to_name: string, kind: string) => ({
      from_kind: 'trigger',
      from_schema: 'app',
      from_name: 'stamp',
      to_kind,
      to_schema: 'app',
      to_name,
      kind,
    })
    const drawn = workflowOf({
      catalog,
      recorded: [
        edge('relation', 'people', 'fires'),
        edge('relation', 'secrets', 'fires'),
        edge('routine', 'touch', 'calls'),
      ] as never,
      declared: [],
      publications: [],
      subscriptions: [],
      eventTriggers: [],
      foreignTables: [],
      scheduler: schedulerOf(),
      scanned: new Map(),
    })
    expect(drawn.edges.map((one) => `${one.from} ${one.kind} ${one.to}`).sort()).toEqual([
      'trigger:app.people:stamp calls routine:app.touch',
      'trigger:app.people:stamp fires relation:app.people',
      'trigger:app.secrets:stamp calls routine:app.touch',
      'trigger:app.secrets:stamp fires relation:app.secrets',
    ])
  })
})
