/**
 * The tenants the platform keeps, against the installer alone: who may see which tenant, what
 * a tenant's group may not be, and that a site's own rows are held apart by the one question
 * every policy asks. The database is PostgreSQL in memory with nothing but the installer in
 * it — no site, and no rows but the tenants made here.
 */
import { beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { fromPglite, pgliteParsers } from '../dev/pglite.ts'
import {
  type Db,
  ident,
  sqlState,
  type TenantDraft,
  tenantMembers,
  tenantPaths,
  tenantRemoveStatement,
  tenants,
  tenantStatement,
  tenantUpdateStatement,
} from '../src/index.ts'

// The installer is the slow part of these tests, and takes longer than five seconds on a
// loaded machine.
setDefaultTimeout(30_000)

const installer = new URL('../install/platform.sql', import.meta.url)

/** The installer in a PostgreSQL of its own, and a way to be each of its roles. */
async function world() {
  const pg = await PGlite.create({ parsers: pgliteParsers, extensions: { btree_gist } })
  const db = fromPglite(pg)
  await pg.exec(await Bun.file(installer).text())
  // PGlite holds one session: become a person the way the dev mode does.
  const as = async (role: string): Promise<Db> => {
    await pg.query('RESET SESSION AUTHORIZATION')
    await pg.query(`SET SESSION AUTHORIZATION ${ident(role)}`)
    return db
  }
  // PGlite's RESET SESSION AUTHORIZATION does not give the session back to the user it was
  // opened by, so the one it was opened as is named here and set again.
  const opened = ((await pg.query(`SELECT session_user::text AS name`)).rows[0] as { name: string })
    .name
  const root = async (): Promise<Db> => {
    await pg.query(`SET SESSION AUTHORIZATION ${ident(opened)}`)
    return db
  }
  return { pg, db, as, root }
}

const admin = 'admin@example.com'
const alice = 'alice@example.com'
const bob = 'bob@example.com'
const carol = 'carol@example.com'
/** A site's own owner: a person who holds no tenant at all. */
const owner = 'shop_owner'

type World = Awaited<ReturnType<typeof world>>
let w: World
/** The three tenants: a parent, its sub-tenant, and one apart from them. */
let northwind: string
let west: string
let contoso: string

const refusal = async (work: () => Promise<unknown>) => {
  try {
    await work()
    return null
  } catch (error) {
    return sqlState(error)
  }
}
const make = async (db: Db, draft: TenantDraft) => {
  const { sql, parameters } = tenantStatement(draft)
  return (await db.query<{ id: string }>(sql, parameters)).rows[0]!.id
}
const titles = async (role: string) => (await tenants(await w.as(role))).map((t) => t.title)

beforeAll(async () => {
  w = await world()
  await w.root()
  await w.pg.exec(`
    CREATE ROLE "${admin}" LOGIN;
    GRANT platform_users, platform_admins TO "${admin}";
    CREATE ROLE ${owner} LOGIN;
    CREATE ROLE planners NOLOGIN;
    CREATE ROLE tenant_northwind NOLOGIN;
    CREATE ROLE tenant_northwind_west NOLOGIN;
    CREATE ROLE tenant_contoso NOLOGIN;
    CREATE ROLE "${alice}" LOGIN;
    CREATE ROLE "${bob}" LOGIN;
    CREATE ROLE "${carol}" LOGIN;
    GRANT platform_users TO ${owner}, "${alice}", "${bob}", "${carol}";
    GRANT planners TO "${alice}", "${bob}";
    GRANT tenant_northwind TO "${alice}";
    GRANT tenant_contoso TO "${bob}";
    GRANT tenant_northwind_west TO "${carol}";
    CREATE SCHEMA shop AUTHORIZATION ${owner};
  `)
  const operator = await w.as(admin)
  northwind = await make(operator, { title: 'Northwind', role: 'tenant_northwind' })
  west = await make(operator, {
    title: 'Northwind West',
    role: 'tenant_northwind_west',
    parent_id: northwind,
  })
  contoso = await make(operator, { title: 'Contoso', role: 'tenant_contoso' })

  // A site's own table, held apart by the one question: its owner holds no tenant, and still
  // may point a column at platform.tenants.
  const shop = await w.as(owner)
  await shop.query(`SELECT platform.create_table('shop', 'orders')`)
  await shop.query(`ALTER TABLE shop.orders
    ADD COLUMN label text NOT NULL,
    ADD COLUMN tenant_id uuid NOT NULL REFERENCES platform.tenants`)
  await shop.query(`CREATE POLICY tenant ON shop.orders
    USING (tenant_id IN (SELECT id FROM platform.reader_tenants()))
    WITH CHECK (tenant_id IN (SELECT id FROM platform.reader_tenants()))`)
  await shop.query(`GRANT USAGE ON SCHEMA shop TO platform_users`)
  await shop.query(`GRANT SELECT, INSERT ON shop.orders TO platform_users`)
})

describe('the statements a tenant is written with', () => {
  test('a tenant is made with its title, its group, its parent and its notes', () => {
    const { sql, parameters } = tenantStatement({ title: 'Northwind', role: 'tenant_northwind' })
    expect(sql).toContain('INSERT INTO platform.tenants')
    expect(sql).toContain('RETURNING id')
    expect(parameters).toEqual(['Northwind', 'tenant_northwind', null, null])
  })
  test('a tenant is changed and taken away under the version the reader saw', () => {
    const draft = { title: 'Northwind', role: 'tenant_northwind', parent_id: null, notes: 'A book' }
    expect(tenantUpdateStatement('an-id', 3, draft)).toEqual({
      sql: `UPDATE platform.tenants
        SET title = $1, role = $2, parent_id = $3, notes = $4
        WHERE id = $5 AND version = $6`,
      parameters: ['Northwind', 'tenant_northwind', null, 'A book', 'an-id', 3],
    })
    expect(tenantRemoveStatement('an-id', 3)).toEqual({
      sql: 'DELETE FROM platform.tenants WHERE id = $1 AND version = $2',
      parameters: ['an-id', 3],
    })
  })
})

describe('the tenants the platform keeps', () => {
  test('a reader sees the tenants whose group they are in, and their sub-tenants', async () => {
    expect(await titles(alice)).toEqual(['Northwind', 'Northwind West'])
    expect(await titles(bob)).toEqual(['Contoso'])
    expect(await titles(carol)).toEqual(['Northwind West'])
    // An operator may grant any role to anyone, and sees them all.
    expect(await titles(admin)).toEqual(['Contoso', 'Northwind', 'Northwind West'])
    expect(await titles(owner)).toEqual([])
  })

  test("a site's rows are held apart by the one question its policies ask", async () => {
    const a = await w.as(alice)
    await a.query(`INSERT INTO shop.orders (label, tenant_id) VALUES ('north', $1), ('west', $2)`, [
      northwind,
      west,
    ])
    const b = await w.as(bob)
    await b.query(`INSERT INTO shop.orders (label, tenant_id) VALUES ('contoso', $1)`, [contoso])
    const labels = async (role: string) =>
      (
        await (
          await w.as(role)
        ).query<{ label: string }>(`SELECT label FROM shop.orders ORDER BY label`)
      ).rows.map((row) => row.label)
    expect(await labels(alice)).toEqual(['north', 'west'])
    expect(await labels(bob)).toEqual(['contoso'])
    expect(await labels(carol)).toEqual(['west'])
    // A row of a tenant she does not hold is refused, though the tenant is there.
    expect(
      await refusal(() =>
        a.query(`INSERT INTO shop.orders (label, tenant_id) VALUES ('theirs', $1)`, [contoso])
      )
    ).toBe('42501')
  })

  test("a tenant's group must be a group of its own that exists", async () => {
    const operator = await w.as(admin)
    // No such role.
    expect(await refusal(() => make(operator, { title: 'Ghost', role: 'tenant_ghost' }))).toBe(
      '23514'
    )
    // A role that signs in.
    expect(await refusal(() => make(operator, { title: 'Alice', role: alice }))).toBe('23514')
    // A group of the platform's own, whose every member would hold the tenant.
    expect(await refusal(() => make(operator, { title: 'Everyone', role: 'platform_users' }))).toBe(
      '23514'
    )
  })

  test("two tenants' groups may not be tied to one another", async () => {
    await w.root()
    await w.pg.query(`CREATE ROLE tenant_tied NOLOGIN`)
    await w.pg.query(`GRANT tenant_contoso TO tenant_tied`)
    const operator = await w.as(admin)
    expect(await refusal(() => make(operator, { title: 'Tied', role: 'tenant_tied' }))).toBe(
      '23514'
    )
    await w.root()
    await w.pg.query(`DROP ROLE tenant_tied`)
  })

  test("a grant between two tenants' groups carries nobody anywhere", async () => {
    // PostgreSQL's own membership says alice is in Contoso now, through the tenant group she
    // holds; a tenant's group belongs to that tenant alone, and is never a road to another.
    await w.root()
    await w.pg.query(`GRANT tenant_contoso TO tenant_northwind`)
    expect(await titles(alice)).toEqual(['Northwind', 'Northwind West'])
    await w.root()
    await w.pg.query(`REVOKE tenant_contoso FROM tenant_northwind`)
  })

  test('the tree is a tree', async () => {
    const operator = await w.as(admin)
    expect(
      await refusal(() =>
        operator.query(`UPDATE platform.tenants SET parent_id = id WHERE title = 'Contoso'`)
      )
    ).toBe('23514')
    // Northwind already sits above Northwind West.
    expect(
      await refusal(() =>
        operator.query(`UPDATE platform.tenants SET parent_id = $1 WHERE title = 'Northwind'`, [
          west,
        ])
      )
    ).toBe('23514')
  })

  test("a tenant is an operator's to write", async () => {
    const a = await w.as(alice)
    // A group that exists and is tied to nobody: the row is refused for who is writing it.
    expect(await refusal(() => make(a, { title: 'Mine', role: 'planners' }))).toBe('42501')
    // She may read Northwind, and may neither change it nor take it away: a row she may not
    // write is no row to her statement.
    const changed = await a.query(
      `UPDATE platform.tenants SET notes = 'mine' WHERE title = 'Northwind'`
    )
    expect(changed.rowCount).toBe(0)
    const removed = await a.query(`DELETE FROM platform.tenants WHERE title = 'Northwind'`)
    expect(removed.rowCount).toBe(0)
    expect(await titles(admin)).toContain('Northwind')
  })

  test('the paths and the members are what the reader may see', async () => {
    const paths = async (role: string) => (await tenantPaths(await w.as(role))).map((p) => p.path)
    expect(await paths(alice)).toEqual(['Northwind', 'Northwind / Northwind West'])
    // A reader of a sub-tenant alone is given a path rooted where their sight starts.
    expect(await paths(carol)).toEqual(['Northwind West'])

    expect(await tenantMembers(await w.as(alice))).toEqual([
      { tenant: 'Northwind', group_role: 'tenant_northwind', member: alice, admin_option: false },
    ])
    expect((await tenantMembers(await w.as(admin))).map((m) => `${m.tenant}: ${m.member}`)).toEqual(
      [`Contoso: ${bob}`, `Northwind: ${alice}`, `Northwind West: ${carol}`]
    )
  })
})
