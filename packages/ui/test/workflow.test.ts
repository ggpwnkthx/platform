import { describe, expect, test } from 'bun:test'
import type { Catalog, Identity, Scheduler } from '@platform/core'
import { statementOf, type Statements } from '../src/change/run.ts'
import type { Signed } from '../src/session/session.ts'
import { addToPublicationStatements, publicationStatements } from '../src/workflow/actions.ts'
import { type BuildContext, buildOf, builds, wireOf } from '../src/workflow/build.ts'
import { gapsOf } from '../src/workflow/gaps.ts'
import { linksOf, shownOf, type WorkflowModel, type WorkflowNode } from '../src/workflow/model.ts'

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
})
