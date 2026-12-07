import { describe, expect, test } from 'bun:test'
import type { Catalog, Db, Identity } from '@platform/core'
import { destructive, type Statements, statementOf } from '../src/change/run.ts'
import { defaultGrants, objectGrants, schemaGrants, tableGrants } from '../src/kinds/grants.ts'
import { routines, sequences, types, views } from '../src/kinds/objects.ts'
import type { Signed } from '../src/session/session.ts'

/**
 * The kinds: what PostgreSQL holds beside rows, said as data — how its rows are read, what
 * its form asks, and the statements a change of it is. The statements are the interface's
 * own doing, so they are looked at here; what PostgreSQL answers is the suite's (`e2e/`).
 */

const identity: Identity = {
  username: 'ada',
  effective_role: 'ada',
  database: 'platform',
  platform_version: null,
  server_version: '18.0',
  can_create_schema: true,
  is_operator: true,
  admits: ['editors'],
}

const table = (name: string, can_grant: boolean) => ({
  schema: 'app',
  name,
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
  can_grant,
})
const column = (table: string, name: string, position: number) => ({
  schema: 'app',
  table,
  name,
  position,
  type: 'text',
  required: false,
  default: null,
  comment: null,
  generated: null,
  identity: null,
  can_select: true,
  can_insert: true,
  can_update: true,
})
const role = (name: string, login: boolean) => ({
  name,
  login,
  inherit: true,
  create_role: false,
  bypass_rls: false,
  superuser: false,
  connection_limit: -1,
  admits: true,
})

/**
 * A catalog of one schema the reader may create in and grant on, one it may not, a table of
 * each, a sequence, a type, and two roles.
 */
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
        name: 'other',
        owner: 'ada',
        kind: 'user',
        can_create: false,
        can_alter: false,
        can_grant: false,
      },
    ],
    tables: [table('people', true), table('secrets', false)],
    columns: [column('people', 'id', 1), column('people', 'email', 2), column('secrets', 'id', 1)],
    relations: [],
    constraints: [],
    types: [{ name: 'mood', schema: 'app', bare: 'mood', label: 'enum', kind: 'enum' }],
    indexes: [],
    joins: [],
    views: [],
    routines: [],
    sequences: [
      {
        schema: 'app',
        name: 'people_id_seq',
        type: 'bigint',
        start: '1',
        increment: '1',
        owner: 'ada',
        can_use: true,
        can_alter: true,
      },
    ],
    triggers: [],
    defaultGrants: [
      {
        for_role: 'ada',
        schema: null,
        objects: 'TABLES',
        grantee: 'editors',
        privilege: 'SELECT',
        grantable: false,
      },
    ],
    objectGrants: [
      {
        schema: 'app',
        objects: 'SEQUENCE',
        name: 'app.people_id_seq',
        grantee: 'editors',
        privilege: 'USAGE',
        grantable: false,
      },
      {
        schema: 'other',
        objects: 'SEQUENCE',
        name: 'other.things_id_seq',
        grantee: 'editors',
        privilege: 'USAGE',
        grantable: false,
      },
    ],
    roles: [role('ada', true), role('editors', false)],
  }) as unknown as Catalog

/** What the kinds read: the identity and the catalog. No database, for none of this opens one. */
const signedOf = () => ({ identity, catalog: catalogOf(), presentations: {} }) as unknown as Signed

/** A database that answers one read with the rows given. */
const dbOf = (rows: unknown[]) =>
  ({
    query: async () => ({ rows, fields: [], command: 'SELECT', rowCount: rows.length }),
  }) as unknown as Db

/** The SQL of a change, as the dialog shows it before it runs. */
const sqlOf = (statements: Statements) => statements.map((one) => statementOf(one).sql)

const app = { schema: 'app' }
const people = { schema: 'app', table: 'people' }
const held = {
  grantee: 'editors',
  held: { SELECT: { whole: false, columns: ['email'] }, INSERT: { whole: true, columns: [] } },
}

describe('the privileges of a table', () => {
  test('what each role holds is gathered from the grants of the table and of its columns', async () => {
    const rows = await tableGrants.read(
      dbOf([
        { schema: 'app', table: 'people', column: null, grantee: 'editors', privilege: 'INSERT' },
        {
          schema: 'app',
          table: 'people',
          column: 'email',
          grantee: 'editors',
          privilege: 'SELECT',
        },
        { schema: 'app', table: 'people', column: 'id', grantee: 'editors', privilege: 'SELECT' },
      ]),
      people,
      signedOf()
    )
    expect(rows).toEqual([
      {
        grantee: 'editors',
        held: {
          INSERT: { whole: true, columns: [] },
          SELECT: { whole: false, columns: ['email', 'id'] },
        },
      },
    ])
  })

  test('the form is filled with what is held: all of a privilege, some columns of it, or none', () => {
    const draft = tableGrants.draft!(people, held)
    expect(draft.grantee).toBe('editors')
    expect(draft.SELECT).toBe('columns')
    expect(draft.select_columns).toEqual(['email'])
    expect(draft.INSERT).toBe('all')
    expect(draft.DELETE).toBe('none')
    // And a grant not yet made asks for everything.
    expect(tableGrants.draft!(people).SELECT).toBe('none')
  })

  test('the form asks who receives it only when the grant is new, and offers columns where they narrow', () => {
    const signed = signedOf()
    const offered = (row?: typeof held) =>
      Object.keys(tableGrants.form!(people, signed, row).schema.properties ?? {})
    expect(offered()).toContain('grantee')
    expect(offered(held)).not.toContain('grantee')
    // Only the privileges that may be limited to columns have a list of them.
    expect(offered()).toEqual(expect.arrayContaining(['select_columns', 'update_columns']))
    expect(offered()).not.toContain('delete_columns')
  })

  test('a change revokes what is given up and grants what is asked', () => {
    const statements = tableGrants.change!(
      { grantee: 'editors', SELECT: 'all', select_columns: [], INSERT: 'none' },
      held,
      people,
      signedOf()
    )
    expect(sqlOf(statements)).toEqual([
      'REVOKE SELECT ("email") ON TABLE "app"."people" FROM "editors";',
      'REVOKE INSERT ON TABLE "app"."people" FROM "editors";',
      'GRANT SELECT ON TABLE "app"."people" TO "editors";',
    ])
  })

  test('a privilege narrowed to columns is granted on those columns alone', () => {
    const statements = tableGrants.change!(
      { grantee: 'editors', SELECT: 'columns', select_columns: ['id', 'email'], INSERT: 'all' },
      held,
      people,
      signedOf()
    )
    expect(sqlOf(statements)).toEqual(['GRANT SELECT ("id") ON TABLE "app"."people" TO "editors";'])
  })

  test("taking a role's privileges away is said to be destructive", () => {
    const statements = tableGrants.remove!(held, people)
    expect(sqlOf(statements)).toEqual([
      'REVOKE ALL PRIVILEGES ON TABLE "app"."people" FROM "editors";',
    ])
    expect(destructive(statements)).toBe(true)
  })

  test('a grant is offered only where PostgreSQL says the reader may grant', () => {
    const signed = signedOf()
    expect(tableGrants.may!.create!(people, signed)).toBe(true)
    expect(tableGrants.may!.create!({ schema: 'app', table: 'secrets' }, signed)).toBe(false)
  })
})

describe('the privileges of a schema, of other objects, and by default', () => {
  test('a privilege on a schema is one row for each privilege a role holds', () => {
    const row = { grantee: 'editors', privilege: 'USAGE', grantable: true }
    expect(schemaGrants.key(row)).toBe('editors:USAGE')
    expect(
      sqlOf(
        schemaGrants.create!(
          { grantee: 'editors', privileges: ['USAGE'], grantable: true },
          app,
          signedOf()
        )
      )
    ).toEqual(['GRANT USAGE ON SCHEMA "app" TO "editors" WITH GRANT OPTION;'])
    expect(sqlOf(schemaGrants.remove!(row, app))).toEqual([
      'REVOKE USAGE ON SCHEMA "app" FROM "editors";',
    ])
  })

  test('a schema is granted on only where the reader may grant', () => {
    const signed = signedOf()
    expect(schemaGrants.may!.create!(app, signed)).toBe(true)
    expect(schemaGrants.may!.create!({ schema: 'other' }, signed)).toBe(false)
  })

  test("the objects a schema's grants are on are its own, and the form offers them", async () => {
    const signed = signedOf()
    expect(await objectGrants.read(dbOf([]), app, signed)).toEqual([
      {
        schema: 'app',
        objects: 'SEQUENCE',
        name: 'app.people_id_seq',
        grantee: 'editors',
        privilege: 'USAGE',
        grantable: false,
      },
    ])
    const { schema } = objectGrants.form!(app, signed)
    expect((schema.properties as Record<string, { enum?: string[] }>).name?.enum).toEqual([
      'app.people_id_seq',
      'mood',
    ])
  })

  test('a grant on a sequence is made and taken away by its own kind', () => {
    const form = {
      objects: 'SEQUENCE',
      name: 'app.people_id_seq',
      privilege: 'USAGE',
      grantee: 'editors',
    }
    expect(sqlOf(objectGrants.create!(form, app, signedOf()))).toEqual([
      'GRANT USAGE ON SEQUENCE "app"."people_id_seq" TO "editors";',
    ])
    expect(sqlOf(objectGrants.remove!({ ...form, schema: 'app', grantable: false }, app))).toEqual([
      'REVOKE USAGE ON SEQUENCE "app"."people_id_seq" FROM "editors";',
    ])
  })

  test("what a role's objects start with is read for that role, and made for it", async () => {
    const signed = signedOf()
    expect(await defaultGrants.read(dbOf([]), { role: 'ada' }, signed)).toHaveLength(1)
    expect(await defaultGrants.read(dbOf([]), { role: 'editors' }, signed)).toEqual([])
    expect(
      sqlOf(
        defaultGrants.create!(
          { objects: 'TABLES', privileges: ['SELECT'], grantee: 'editors' },
          { role: 'ada' },
          signed
        )
      )
    ).toEqual(['ALTER DEFAULT PRIVILEGES FOR ROLE "ada" GRANT SELECT ON TABLES TO "editors";'])
  })

  test('defaults are set only for the reader, and for the roles the reader may admit to', () => {
    const signed = signedOf()
    expect(defaultGrants.may!.create!({ role: 'ada' }, signed)).toBe(true)
    expect(defaultGrants.may!.create!({ role: 'editors' }, signed)).toBe(true)
    expect(defaultGrants.may!.create!({ role: 'nobody' }, signed)).toBe(false)
  })
})

describe('the objects of a schema', () => {
  test('a type is made in its schema, and dropped by what it is', () => {
    const signed = signedOf()
    expect(
      sqlOf(
        types.create!(
          { name: 'mood', kind: 'enum', values: ['glad', 'sad'], base: '', check: '', columns: '' },
          app,
          signed
        )
      )
    ).toEqual(['CREATE TYPE "app"."mood" AS ENUM (\'glad\', \'sad\');'])
    // A domain is dropped as a domain, and both are dropped in the schema that holds them.
    expect(
      sqlOf(
        types.remove!({ name: 'mood', schema: 'app', bare: 'mood', label: '', kind: 'enum' }, app)
      )
    ).toEqual(['DROP TYPE "app"."mood";'])
    expect(
      sqlOf(
        types.remove!(
          { name: 'positive', schema: 'app', bare: 'positive', label: '', kind: 'domain' },
          app
        )
      )
    ).toEqual(['DROP DOMAIN "app"."positive";'])
  })

  test('a thing is made only where the reader may create', () => {
    const signed = signedOf()
    expect(types.may!.create!(app, signed)).toBe(true)
    expect(types.may!.create!({ schema: 'other' }, signed)).toBe(false)
  })

  test('a view is replaced, and a materialized one is only refreshed', () => {
    const form = { name: 'v', query: 'SELECT 2', materialized: false, securityInvoker: true }
    const plain = {
      schema: 'app',
      name: 'v',
      kind: 'view',
      definition: 'SELECT 1',
      security_invoker: true,
      populated: true,
    }
    const kept = { ...plain, kind: 'materialized view' }
    expect(sqlOf(views.change!(form, plain, app, signedOf()))).toEqual([
      'CREATE OR REPLACE VIEW "app"."v" WITH (security_invoker = true) AS SELECT 2;',
    ])
    expect(sqlOf(views.change!(form, kept, app, signedOf()))).toEqual([
      'REFRESH MATERIALIZED VIEW "app"."v";',
    ])
    // A view reads as the reader unless it is said otherwise.
    expect(views.draft!(app, { ...kept, security_invoker: false }).securityInvoker).toBe(false)
    expect(views.draft!(app).securityInvoker).toBe(true)
  })

  test('a routine is known by its signature, and dropped as what it is', () => {
    const row = {
      schema: 'app',
      name: 'f',
      signature: 'f()',
      arguments: '',
      returns: 'void',
      kind: 'p',
      language: 'sql',
      security_definer: false,
      volatility: 'volatile',
      owner: 'ada',
      comment: null,
      body: 'BEGIN END',
      can_execute: true,
      can_alter: true,
    }
    expect(routines.key(row)).toBe('f()')
    expect(routines.draft!(app, row).kind).toBe('procedure')
    expect(sqlOf(routines.remove!(row, app))).toEqual(['DROP PROCEDURE f();'])
    expect(sqlOf(routines.remove!({ ...row, kind: 'f' }, app))).toEqual(['DROP FUNCTION f();'])
  })

  test('a sequence is made as it is asked for, and dropped only by one who may alter it', () => {
    const signed = signedOf()
    expect(sqlOf(sequences.create!({ name: 's', start: 5, increment: 2 }, app, signed))).toEqual([
      'CREATE SEQUENCE "app"."s" INCREMENT BY 2 START WITH 5;',
    ])
    expect(
      sequences.may!.remove!(
        {
          schema: 'app',
          name: 's',
          type: 'bigint',
          start: '1',
          increment: '1',
          owner: 'ada',
          can_use: true,
          can_alter: false,
        },
        signed
      )
    ).toBe(false)
  })
})
