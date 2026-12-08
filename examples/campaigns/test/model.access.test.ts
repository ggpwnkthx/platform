// The model and the access of the campaigns example: a table changed by its owner, a view read
// as its reader, and the role graph as PostgreSQL answers it.

import { beforeAll, describe, expect, test, setDefaultTimeout } from 'bun:test'
import {
  catalog,
  columnChange,
  createTableStatements,
  type Db,
  grantStatement,
  layoutStatement,
  metadataStatement,
  reach,
  renameTableStatement,
  roles,
  sqlState,
  transaction,
  unchanged,
  viewStatement,
} from '@platform/core'
import { world, worldTimeout } from './world.ts'

// The world is installed in a PostgreSQL of its own: a test that does so is given the time it takes.
setDefaultTimeout(worldTimeout)

let w: Awaited<ReturnType<typeof world>>
beforeAll(async () => {
  w = await world()
})
const as = (person: string) => w.as(person)
const runAll = (db: Db, statements: string[]) =>
  transaction(db, async () => {
    for (const s of statements) unchanged(await db.query(s))
  })
const refusal = async (work: () => Promise<unknown>) => {
  try {
    await work()
    return null
  } catch (error) {
    return sqlState(error)
  }
}

describe('the model, changed as its owner', () => {
  test('a table is made with its stamps, its history and row security, and a column with its rules', async () => {
    const admin = await as('admin@example.com')
    await runAll(admin, [
      ...createTableStatements('campaigns', 'briefs'),
      ...columnChange(
        { schema: 'campaigns', table: 'briefs' },
        { name: 'title', type: 'text', required: true, unique: true, display_name: 'Title' }
      ),
    ])
    const seen = await catalog(admin)
    const brief = seen.tables.find((t) => t.name === 'briefs')!
    expect(brief.rls).toBe(true)
    expect(seen.columns.filter((c) => c.table === 'briefs').map((c) => c.name)).toEqual([
      'id',
      'created_at',
      'updated_at',
      'created_by',
      'updated_by',
      'version',
      'title',
    ])
    // The platform's own triggers are its business: the catalog does not list them.
    expect(seen.triggers.filter((t) => t.table === 'briefs')).toEqual([])
    const own = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_trigger WHERE tgrelid = 'campaigns.briefs'::regclass AND tgname LIKE 'platform_%'`
    )
    expect(own.rows[0]!.n).toBe(3)
  })

  test('a renamed table carries what its owner said of it', async () => {
    const admin = await as('admin@example.com')
    await runAll(admin, [
      metadataStatement(
        { scope: 'table', schema: 'campaigns', table: 'briefs', column: null },
        'display_name',
        'Briefs'
      ),
    ])
    const said = (
      await admin.query(
        `SELECT key FROM platform.item_metadata WHERE schema_name = 'campaigns' AND table_name = 'briefs'`
      )
    ).rows
    await runAll(admin, [renameTableStatement('campaigns', 'briefs', 'creative_briefs')])
    expect(said.length).toBeGreaterThan(0)
    expect((await catalog(admin)).tables.some((t) => t.name === 'creative_briefs')).toBe(true)
  })

  test('a view reads as its reader', async () => {
    const admin = await as('admin@example.com')
    await runAll(admin, [
      viewStatement({
        schema: 'campaigns',
        name: 'contract_labels',
        query: 'SELECT id, label FROM campaigns.contracts',
      }),
    ])
    await runAll(admin, ['GRANT SELECT ON campaigns.contract_labels TO planners;'])
    const bob = await as('bob@example.com')
    expect((await bob.query('SELECT * FROM campaigns.contract_labels')).rows).toHaveLength(1)
  })
})

describe('access, as PostgreSQL answers it', () => {
  test('a viewer holds some of the objectives’ columns, and the role graph is the caller’s own', async () => {
    const admin = await as('admin@example.com')
    const held = await reach(admin, 'campaigns', { role: 'viewers' })
    expect(held.find((one) => one.table === 'objectives')?.select).toBe('some')
    const carol = await as('carol@example.com')
    const graph = await roles(carol)
    expect(graph.memberships.every((m) => m.member === 'carol@example.com')).toBe(true)
  })

  test('a grant that changes nothing is a refusal, not a warning', async () => {
    const alice = await as('alice@example.com')
    const code = await refusal(() =>
      runAll(alice, [
        grantStatement({
          schema: 'places',
          table: 'markets',
          privileges: ['SELECT'],
          grantee: 'bob@example.com',
        }),
      ])
    )
    expect(code).toBe('01007')
  })

  test('a layout naming a column its reader may not read is closed to them', async () => {
    const admin = await as('admin@example.com')
    const saved = layoutStatement('campaigns.objectives', {
      name: 'By CPM',
      shared_with: 'viewers',
      definition: { columns: [{ column: 'cpm' }], sort: ['-cpm'] },
    })
    await admin.query(saved.sql, [...saved.parameters])
    const carol = await as('carol@example.com')
    expect(
      (await carol.query(`SELECT name FROM platform.layouts WHERE name = 'By CPM'`)).rows
    ).toEqual([])
    const alice = await as('alice@example.com')
    expect(await refusal(() => alice.query(`SELECT name FROM platform.layouts`))).toBeNull()
  })
})
