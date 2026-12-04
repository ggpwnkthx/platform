// The campaigns example's own rules: the tenancy that holds the rows apart, the pricing
// trigger, the deferred constraints, and the versions every row keeps.

import { beforeAll, describe, expect, test } from 'bun:test'
import { type Db, sqlState } from '@platform/core'
import { world } from './world.ts'

type World = Awaited<ReturnType<typeof world>>
let w: World
beforeAll(async () => {
  w = await world()
})

const count = async (db: Db, relation: string) =>
  (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${relation}`)).rows[0]!.n
const refusal = async (work: () => Promise<unknown>) => {
  try {
    await work()
  } catch (error) {
    return sqlState(error)
  }
  return null
}

describe('the campaigns example, as each person', () => {
  test('a tenant is seen by its members, and a parent tenant sees its child', async () => {
    expect(await count(await w.as('alice@example.com'), 'campaigns.tenants')).toBe(2)
    expect(await count(await w.as('bob@example.com'), 'campaigns.tenants')).toBe(1)
    expect(await count(await w.as('carol@example.com'), 'campaigns.tenants')).toBe(1)
  })

  test('rows are inherited through their parent: advertiser, contract, objective, its audiences', async () => {
    const alice = await w.as('alice@example.com')
    expect(await count(alice, 'campaigns.advertisers')).toBe(5)
    expect(await count(alice, 'campaigns.contracts')).toBe(3)
    expect(await count(alice, 'campaigns.objectives')).toBe(6)
    expect(await count(alice, 'campaigns_audiences.objective_audiences')).toBe(8)
    const bob = await w.as('bob@example.com')
    expect(await count(bob, 'campaigns.objectives')).toBe(3)
    expect(await count(bob, 'campaigns_audiences.audiences')).toBe(3)
  })

  test('a viewer reads everything but the commercial terms', async () => {
    const carol = await w.as('carol@example.com')
    expect(await count(carol, 'campaigns.objectives')).toBe(3)
    expect(await refusal(() => carol.query('SELECT cpm FROM campaigns.objectives'))).toBe('42501')
    expect(await refusal(() => carol.query('SELECT name FROM campaigns.objectives'))).toBeNull()
  })

  test('a budget is worked out from the impressions owed at the CPM', async () => {
    const root = await w.root()
    const { rows } = await root.query<{ budget: string; impressions_owed: number }>(
      `SELECT budget, impressions_owed FROM campaigns.objectives WHERE name = 'Mor Furniture Portland trail'`
    )
    expect(rows[0]).toEqual({ budget: '14400.00', impressions_owed: 800000 })
  })

  test('a new CPM re-prices the budget from the impressions owed', async () => {
    const alice = await w.as('alice@example.com')
    const { rows } = await alice.query<{ budget: string }>(
      `UPDATE campaigns.objectives SET cpm = 10 WHERE name = 'Mor Furniture Portland trail' RETURNING budget`
    )
    expect(rows[0]!.budget).toBe('8000.00')
  })

  test('a contract left without a tenant is refused when the transaction commits', async () => {
    const alice = await w.as('alice@example.com')
    await alice.query('BEGIN')
    await alice.query(`INSERT INTO campaigns.contracts (label) VALUES ('orphan')`)
    expect(await refusal(() => alice.query('COMMIT'))).toBe('23514')
  })

  test('a planner may report an issue with a place and change nothing else of it', async () => {
    const alice = await w.as('alice@example.com')
    const updated = await alice.query(
      `UPDATE campaigns_places.geoframes SET issue_detail = 'Polygon misses the lot' WHERE external_id = 'EF~34273'`
    )
    expect(updated.rowCount).toBe(1)
    expect(
      await refusal(() =>
        alice.query(
          `UPDATE campaigns_places.geoframes SET title = 'x' WHERE external_id = 'EF~34273'`
        )
      )
    ).toBe('42501')
  })

  test('a market title is unique within its advertiser', async () => {
    const alice = await w.as('alice@example.com')
    const refused = await refusal(() =>
      alice.query(`INSERT INTO campaigns_places.markets (title, advertiser_id)
                   SELECT 'Mor Furniture - Phoenix', id FROM campaigns.advertisers WHERE title = 'Mor Furniture'`)
    )
    expect(refused).toBe('23505')
  })
})

describe('the tenancy of the campaigns example', () => {
  const label = async (db: Db, contract: string) =>
    (
      await db.query<{ label: string }>(
        `SELECT label FROM campaigns.contracts WHERE label = '${contract}'`
      )
    ).rows

  test('a planner claims a contract they wrote, for a tenant they are in', async () => {
    const alice = await w.as('alice@example.com')
    await alice.query('BEGIN')
    await alice.query(`INSERT INTO campaigns.contracts (label) VALUES ('Alice own contract')`)
    await alice.query(`INSERT INTO campaigns.contract_tenants (contract_id, tenant_id)
                       SELECT id, (SELECT id FROM campaigns.tenants WHERE title = 'Northwind')
                         FROM campaigns.contracts WHERE label = 'Alice own contract'`)
    await alice.query('COMMIT')
    expect((await label(alice, 'Alice own contract')).length).toBe(1)
    await alice.query(`DELETE FROM campaigns.contracts WHERE label = 'Alice own contract'`)
  })

  test('a planner may not annex a contract of another tenant', async () => {
    const root = await w.root()
    const { rows } = await root.query<{ id: string; tenant_id: string }>(
      `SELECT c.id, (SELECT id FROM campaigns.tenants WHERE title = 'Contoso') AS tenant_id
         FROM campaigns.contracts c WHERE c.label = 'NW-2026-021 Closets Portland'`
    )
    const bob = await w.as('bob@example.com')
    const refused = await refusal(() =>
      bob.query(
        `INSERT INTO campaigns.contract_tenants (contract_id, tenant_id) VALUES ('${rows[0]!.id}', '${rows[0]!.tenant_id}')`
      )
    )
    expect(refused).toBe('42501')
    // Nothing became visible, so nothing can be read or written through it.
    expect((await label(bob, 'NW-2026-021 Closets Portland')).length).toBe(0)
    const changed = await bob.query(
      `UPDATE campaigns.contracts SET label = 'hijacked' WHERE label = 'NW-2026-021 Closets Portland'`
    )
    expect(changed.rowCount).toBe(0)
  })

  test('the administrator may still grant a contract to a tenant', async () => {
    const root = await w.root()
    const { rows } = await root.query<{ id: string; tenant_id: string }>(
      `SELECT c.id, (SELECT id FROM campaigns.tenants WHERE title = 'Contoso') AS tenant_id
         FROM campaigns.contracts c WHERE c.label = 'NW-2026-021 Closets Portland'`
    )
    const admin = await w.as('admin@example.com')
    await admin.query(
      `INSERT INTO campaigns.contract_tenants (contract_id, tenant_id) VALUES ('${rows[0]!.id}', '${rows[0]!.tenant_id}')`
    )
    const bob = await w.as('bob@example.com')
    expect((await label(bob, 'NW-2026-021 Closets Portland')).length).toBe(1)
    const admin2 = await w.as('admin@example.com')
    await admin2.query(
      `DELETE FROM campaigns.contract_tenants WHERE contract_id = '${rows[0]!.id}' AND tenant_id = '${rows[0]!.tenant_id}'`
    )
  })

  test('a parent tenant sees its sub-tenants, and a sub-tenant does not see its parent', async () => {
    const titles = async () => {
      const db = await w.as('alice@example.com')
      return (
        await db.query<{ title: string }>(`SELECT title FROM campaigns.tenants ORDER BY title`)
      ).rows.map((r) => r.title)
    }
    expect(await titles()).toEqual(['Northwind', 'Northwind West'])
    const carol = await w.as('carol@example.com')
    expect(
      (
        await carol.query<{ title: string }>(`SELECT title FROM campaigns.tenants ORDER BY title`)
      ).rows.map((r) => r.title)
    ).toEqual(['Northwind West'])
  })

  test('a tenant may not be given a role the deployment shares', async () => {
    const admin = await w.as('admin@example.com')
    const refused = await refusal(() =>
      admin.query(
        `INSERT INTO campaigns.tenants (title, role) VALUES ('Borrowed', 'campaigns_planners')`
      )
    )
    expect(refused).toBe('23514')
  })

  test("a tenant's group is not a road to another tenant", async () => {
    // A grant between two tenants' groups would, without the rule, carry one tenant's
    // members into the other tenant's rows. It is made -- by the one who may make it --
    // and it carries nobody.
    const root = await w.root()
    await root.query(`GRANT tenant_contoso TO tenant_northwind`)
    const bob = await w.as('bob@example.com')
    expect(
      (
        await bob.query<{ title: string }>(`SELECT title FROM campaigns.tenants ORDER BY title`)
      ).rows.map((r) => r.title)
    ).toEqual(['Contoso'])
    const alice = await w.as('alice@example.com')
    expect(
      (
        await alice.query<{ title: string }>(`SELECT title FROM campaigns.tenants ORDER BY title`)
      ).rows.map((r) => r.title)
    ).toEqual(['Northwind', 'Northwind West'])
    const root2 = await w.root()
    await root2.query(`REVOKE tenant_contoso FROM tenant_northwind`)
  })

  test('an administrator may say who is in a tenant', async () => {
    const admin = await w.as('admin@example.com')
    // The tenant's group is a PostgreSQL group: putting a person in it is a GRANT, and the
    // administrators hold that right. Holding a tenant brings its sub-tenants with it.
    await admin.query(`GRANT tenant_northwind TO "bob@example.com"`)
    try {
      const bob = await w.as('bob@example.com')
      expect(
        (
          await bob.query<{ title: string }>(`SELECT title FROM campaigns.tenants ORDER BY title`)
        ).rows.map((r) => r.title)
      ).toEqual(['Contoso', 'Northwind', 'Northwind West'])
    } finally {
      const admin2 = await w.as('admin@example.com')
      await admin2.query(`REVOKE tenant_northwind FROM "bob@example.com"`)
    }
    const bob2 = await w.as('bob@example.com')
    expect(
      (
        await bob2.query<{ title: string }>(`SELECT title FROM campaigns.tenants ORDER BY title`)
      ).rows.map((r) => r.title)
    ).toEqual(['Contoso'])
  })

  test('an administrator gives a person a tenant, and the rights they have there', async () => {
    const root = await w.root()
    await root.query(`CREATE ROLE "erin@example.com" LOGIN`)
    await root.query(`GRANT platform_users TO "erin@example.com"`)
    const admin = await w.as('admin@example.com')
    await admin.query(`SELECT campaigns.give_access('Northwind', 'erin@example.com', 'viewer')`)
    try {
      const erin = await w.as('erin@example.com')
      expect(
        (
          await erin.query<{ title: string }>(`SELECT title FROM campaigns.tenants ORDER BY title`)
        ).rows.map((r) => r.title)
      ).toEqual(['Northwind', 'Northwind West'])
      // A viewer reads the rows of that tenant, but not the commercial terms.
      expect(
        (await erin.query(`SELECT count(name)::int AS n FROM campaigns.objectives`)).rows[0]!.n
      ).toBe(6)
      const refused = await refusal(() => erin.query(`SELECT cpm FROM campaigns.objectives`))
      expect(refused).toBe('42501')
    } finally {
      const admin2 = await w.as('admin@example.com')
      await admin2.query(`REVOKE tenant_northwind FROM "erin@example.com"`)
      await admin2.query(`REVOKE campaigns_viewers FROM "erin@example.com"`)
      const root2 = await w.root()
      await root2.query(`DROP ROLE "erin@example.com"`)
    }
  })

  test('a planner may not give anyone a tenant', async () => {
    const alice = await w.as('alice@example.com')
    const refused = await refusal(() =>
      alice.query(`SELECT campaigns.give_access('Northwind', 'bob@example.com')`)
    )
    expect(refused).toBe('42501')
  })

  test('the people in a tenant are the ones PostgreSQL holds, and the view says whose', async () => {
    const admin = await w.as('admin@example.com')
    const all = await admin.query<{ tenant: string; member: string }>(
      `SELECT tenant, member FROM campaigns.tenant_members ORDER BY tenant, member`
    )
    expect(all.rows).toContainEqual({ tenant: 'Northwind', member: 'alice@example.com' })
    expect(all.rows).toContainEqual({ tenant: 'Contoso', member: 'bob@example.com' })
    expect(all.rows).toContainEqual({ tenant: 'Northwind West', member: 'carol@example.com' })
    // A reader sees the memberships they may see: their own, and no one else's.
    const bob = await w.as('bob@example.com')
    const seen = await bob.query<{ tenant: string; member: string }>(
      `SELECT tenant, member FROM campaigns.tenant_members ORDER BY tenant, member`
    )
    expect(seen.rows).toEqual([{ tenant: 'Contoso', member: 'bob@example.com' }])
  })

  test('a matchback left without an objective is refused when the transaction commits', async () => {
    const bob = await w.as('bob@example.com')
    await bob.query('BEGIN')
    await bob.query(`INSERT INTO campaigns_measurement.matchbacks (name) VALUES ('orphan')`)
    expect(await refusal(() => bob.query('COMMIT'))).toBe('23514')
  })

  test('a planner may not annex a matchback of another tenant', async () => {
    // A matchback is seen through the objectives that measure it, so a link is the way in:
    // the writer's check on the link is what keeps a planner from measuring somebody else's
    // matchback with an objective of their own.
    const root = await w.root()
    const { rows } = await root.query<{ id: string; objective_id: string }>(
      `SELECT mo.matchback_id AS id,
              (SELECT o.id FROM campaigns.objectives o
                 JOIN campaigns.contract_tenants ct ON ct.contract_id = o.contract_id
                 JOIN campaigns.tenants t ON t.id = ct.tenant_id
                WHERE t.title = 'Contoso' ORDER BY o.name LIMIT 1) AS objective_id
         FROM campaigns_measurement.matchback_objectives mo
         JOIN campaigns.objectives o ON o.id = mo.objective_id
         JOIN campaigns.contract_tenants ct ON ct.contract_id = o.contract_id
         JOIN campaigns.tenants t ON t.id = ct.tenant_id
        WHERE t.title = 'Northwind' ORDER BY o.name LIMIT 1`
    )
    const bob = await w.as('bob@example.com')
    const refused = await refusal(() =>
      bob.query(
        `INSERT INTO campaigns_measurement.matchback_objectives (matchback_id, objective_id)
         VALUES ('${rows[0]!.id}', '${rows[0]!.objective_id}')`
      )
    )
    expect(refused).toBe('42501')
    // Nothing became visible, so nothing can be read or written through it.
    const seen = await bob.query(
      `SELECT id FROM campaigns_measurement.matchbacks WHERE id = '${rows[0]!.id}'`
    )
    expect(seen.rows.length).toBe(0)
    const changed = await bob.query(
      `UPDATE campaigns_measurement.matchbacks SET name = 'hijacked' WHERE id = '${rows[0]!.id}'`
    )
    expect(changed.rowCount).toBe(0)
  })

  test('a planner measures a matchback they hold, and writes one with its first link', async () => {
    const root = await w.root()
    const { rows } = await root.query<{ id: string; objective_id: string }>(
      `SELECT mo.matchback_id AS id,
              (SELECT o.id FROM campaigns.objectives o
                 JOIN campaigns.contract_tenants ct ON ct.contract_id = o.contract_id
                 JOIN campaigns.tenants t ON t.id = ct.tenant_id
                WHERE t.title = 'Contoso'
                  AND NOT EXISTS (SELECT 1 FROM campaigns_measurement.matchback_objectives x
                                   WHERE x.matchback_id = mo.matchback_id AND x.objective_id = o.id)
                ORDER BY o.name LIMIT 1) AS objective_id
         FROM campaigns_measurement.matchback_objectives mo
         JOIN campaigns.objectives o ON o.id = mo.objective_id
         JOIN campaigns.contract_tenants ct ON ct.contract_id = o.contract_id
         JOIN campaigns.tenants t ON t.id = ct.tenant_id
        WHERE t.title = 'Contoso' ORDER BY o.name LIMIT 1`
    )
    const bob = await w.as('bob@example.com')
    // Every objective that measures it already is one he may see, so he may say what it
    // measures with another of his.
    await bob.query(
      `INSERT INTO campaigns_measurement.matchback_objectives (matchback_id, objective_id)
       VALUES ('${rows[0]!.id}', '${rows[0]!.objective_id}')`
    )
    const linked = await bob.query(
      `SELECT matchback_id FROM campaigns_measurement.matchback_objectives
        WHERE matchback_id = '${rows[0]!.id}' AND objective_id = '${rows[0]!.objective_id}'`
    )
    expect(linked.rows.length).toBe(1)
    await bob.query(
      `DELETE FROM campaigns_measurement.matchback_objectives
        WHERE matchback_id = '${rows[0]!.id}' AND objective_id = '${rows[0]!.objective_id}'`
    )
    // The one statement the interface writes: the matchback and its first link together. The
    // row is not there to be read yet, so the writer's check has to hold without reading it.
    const made = await bob.query<{ id: string }>(
      `WITH new_row AS (INSERT INTO campaigns_measurement.matchbacks (name)
         VALUES ('Bob writes one') RETURNING id),
            link_1 AS (INSERT INTO campaigns_measurement.matchback_objectives (matchback_id, objective_id)
                       SELECT new_row.id, '${rows[0]!.objective_id}' FROM new_row)
       SELECT id FROM new_row`
    )
    const bob2 = await w.as('bob@example.com')
    expect(
      (
        await bob2.query(
          `SELECT name FROM campaigns_measurement.matchbacks WHERE id = '${made.rows[0]!.id}'`
        )
      ).rows
    ).toEqual([{ name: 'Bob writes one' }])
    await bob2.query(
      `DELETE FROM campaigns_measurement.matchbacks WHERE id = '${made.rows[0]!.id}'`
    )
  })

  test('a viewer may not ask what a claim is worth', async () => {
    // The answer tells whether something measures a matchback the reader may not see, so it
    // is given to the planners, who could learn it by trying to write one anyway.
    const carol = await w.as('carol@example.com')
    expect(
      await refusal(() =>
        carol.query(`SELECT campaigns_measurement.matchback_is_claimable(gen_random_uuid())`)
      )
    ).toBe('42501')
    const alice = await w.as('alice@example.com')
    expect(
      await refusal(() => alice.query(`SELECT campaigns.contract_is_claimable(gen_random_uuid())`))
    ).toBeNull()
  })
})

const versionsOf = async (db: Db, table: string, where: string) =>
  (
    await db.query<{ version: number; ended_how: string; data: Record<string, unknown> }>(
      `SELECT version::int, ended_how, data FROM platform.row_versions
        WHERE relation = 'campaigns.${table}'::regclass
          AND id IN (SELECT id FROM campaigns.${table} WHERE ${where})
        ORDER BY since`
    )
  ).rows

describe('the versions every row keeps', () => {
  test('an edit keeps the version it ends, and PostgreSQL keeps the versions apart', async () => {
    const alice = await w.as('alice@example.com')
    const kept = await versionsOf(alice, 'objectives', `name = 'Mor Furniture Phoenix spring'`)
    expect(kept.map((v) => [v.version, v.data.impressions_owed])).toEqual([
      [1, 2000000],
      [2, 2600000],
    ])
    // The temporal key: no second version of a row can claim a time another one holds.
    const root = await w.root()
    const overlapping = await refusal(() =>
      root.query(`INSERT INTO platform.versions (relation, table_key, id, period, version, ended_by, ended_how, data)
                  SELECT relation, table_key, id, period, 9, 'x', 'UPDATE', '{}' FROM platform.versions LIMIT 1`)
    )
    expect(overlapping).toBe('23P01')
  })

  test('nobody writes a version but the trigger', async () => {
    const alice = await w.as('alice@example.com')
    expect(
      await refusal(() =>
        alice.query(`INSERT INTO platform.versions (relation, table_key, id, period, version, ended_by, ended_how, data)
                     VALUES ('campaigns_audiences.tags'::regclass, gen_random_uuid(), gen_random_uuid(), tstzrange(now(), null), 1, 'x', 'UPDATE', '{}')`)
      )
    ).toBe('42501')
    expect(await refusal(() => alice.query('SELECT * FROM platform.versions'))).toBe('42501')
  })

  test('a reader sees the versions of the rows they may read, cut to their columns', async () => {
    const carol = await w.as('carol@example.com')
    const seen = await carol.query<{ data: Record<string, unknown> }>(
      `SELECT data FROM platform.row_versions WHERE relation = 'campaigns.objectives'::regclass`
    )
    expect(seen.rows.length).toBeGreaterThan(0)
    for (const { data } of seen.rows) {
      expect(data).not.toHaveProperty('cpm')
      expect(data).not.toHaveProperty('budget')
      expect(data).toHaveProperty('impressions_owed')
    }
    const bob = await w.as('bob@example.com')
    expect(await versionsOf(bob, 'objectives', `name = 'Mor Furniture Phoenix spring'`)).toEqual([])
    const all = await bob.query<{ name: string }>(
      `SELECT DISTINCT data->>'name' AS name FROM platform.row_versions
        WHERE relation = 'campaigns.objectives'::regclass`
    )
    expect(all.rows.map((r) => r.name)).toEqual(['Rent King Lakeland clearance'])
  })

  test('a removed row keeps its last version, which its table owners read', async () => {
    const alice = await w.as('alice@example.com')
    const removed = await alice.query<{ id: string }>(
      `DELETE FROM campaigns_audiences.audiences WHERE name = 'Phoenix new movers' RETURNING id::text`
    )
    const id = removed.rows[0]!.id
    const ask = `SELECT ended_how, ended_by, data->>'name' AS name FROM platform.row_versions
                  WHERE relation = 'campaigns_audiences.audiences'::regclass AND id = '${id}'`
    expect((await alice.query(ask)).rows).toEqual([])
    const admin = await w.as('admin@example.com')
    expect((await admin.query(ask)).rows).toEqual([
      { ended_how: 'DELETE', ended_by: 'alice@example.com', name: 'Phoenix new movers' },
    ])
  })

  test('TRUNCATE is refused: it would end rows without their versions', async () => {
    const root = await w.root()
    const refused = await root
      .query('TRUNCATE campaigns_measurement.matchback_blacklists')
      .then(() => null)
      .catch((error: Error) => error.message)
    expect(refused).toContain('without keeping their versions')
  })

  test('a table made another way can keep versions; one without a uuid id cannot', async () => {
    const root = await w.root()
    await root.query(
      'CREATE TABLE campaigns.scratch (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), body text)'
    )
    await root.query(`SELECT platform.keep_versions('campaigns.scratch')`)
    await root.query(`INSERT INTO campaigns.scratch (body) VALUES ('first')`)
    await root.query(`UPDATE campaigns.scratch SET body = 'second'`)
    const kept = await root.query<{ body: string; version: number }>(
      `SELECT data->>'body' AS body, version::int FROM platform.versions
        WHERE relation = 'campaigns.scratch'::regclass`
    )
    expect(kept.rows).toEqual([{ body: 'first', version: 1 }])
    await root.query('CREATE TABLE campaigns.numbered (id int PRIMARY KEY)')
    expect(
      await refusal(() => root.query(`SELECT platform.keep_versions('campaigns.numbered')`))
    ).toBe('42P16')
    await root.query('DROP TABLE campaigns.scratch, campaigns.numbered')
  })
})
