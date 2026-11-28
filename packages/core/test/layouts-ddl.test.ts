import { beforeAll, describe, expect, test } from 'bun:test'
import { admin, alice, articles, bob, layouts, save, sees } from './layouts-world.ts'

let w: Awaited<ReturnType<typeof layouts>>
beforeAll(async () => {
  w = await layouts()
})

const file = (path: string) => Bun.file(new URL(`../../../${path}`, import.meta.url)).text()
/** The findings the doctor gives, as a reader of them. */
const findings = async () =>
  (await w.q(`SELECT finding, said FROM pg_temp.doctor()`)).map((row) => String(row.said))

describe('what DDL does to a layout', () => {
  test('without the guard they stay, and the doctor says so', async () => {
    await w.as(bob)
    await w.db.query(`SELECT platform.create_table('crm', 'scratch')`)
    expect(await save(w, 'crm.scratch', 'Left behind', {})).toBe('ok')
    await w.as(bob)
    await w.db.query(`DROP TABLE crm.scratch`)
    await w.root()
    // The rows are nobody's to see: the table is gone, and so is every right on it.
    expect(
      await w.one(`SELECT count(*)::int FROM platform.layouts WHERE name = 'Left behind'`)
    ).toBe(1)
    await w.exec(await file('deploy/sql/doctor.sql'))
    expect(
      (await findings()).some((said) => said.includes('layouts are of a table that is gone'))
    ).toBe(true)
  })

  test('a table that is dropped takes its layouts with it, once the guard is there', async () => {
    await w.root()
    await w.exec(await file('deploy/sql/guard.sql'))
    // The guard does not watch platform.layouts: it carries no audit trigger.
    expect(
      await w.one(`SELECT platform.guard_state() ? 'platform.layouts'::regclass::oid::text`)
    ).toBe(false)
    await w.as(bob)
    await w.db.query(`SELECT platform.create_table('crm', 'scratch')`)
    expect(await save(w, 'crm.scratch', 'Scratch grid', {})).toBe('ok')
    expect(await save(w, 'crm.scratch', 'Scratch for sales', {}, 'sales')).toBe('ok')
    expect(await w.state(`DROP TABLE crm.scratch`)).toBe('ok')
    await w.root()
    expect(
      await w.one(`SELECT count(*)::int FROM platform.layouts WHERE name LIKE 'Scratch%'`)
    ).toBe(0)
  })

  test('a renamed table keeps its layouts: the table is named by its oid', async () => {
    await w.as(bob)
    expect(
      await save(w, 'crm.accounts', 'Bob: customers', {
        filter: { column: 'type', op: 'eq', value: 'customer' },
      })
    ).toBe('ok')
    expect(await w.state(`ALTER TABLE crm.accounts RENAME TO companies`)).toBe('ok')
    expect(
      await w.q(
        `SELECT relation::text AS relation FROM platform.layouts WHERE name = 'Bob: customers'`
      )
    ).toEqual([{ relation: 'crm.companies' }])
    await w.as(bob)
    expect(await w.state(`ALTER TABLE crm.companies RENAME TO accounts`)).toBe('ok')
  })

  test('a renamed column closes the layouts that name it, and the owner carries them across', async () => {
    await w.as(alice)
    expect(
      await save(
        w,
        articles,
        'Desk: review queue',
        { sort: [{ column: 'status' }] },
        'newsroom_reader'
      )
    ).toBe('ok')
    await w.as(admin)
    expect(await w.state(`ALTER TABLE newsroom.articles RENAME COLUMN status TO state`)).toBe('ok')
    await w.as(bob)
    expect(await sees(w, 'Desk: review queue')).toBe(0)
    await w.as(alice)
    expect(
      await w.q(
        `SELECT platform.reads_layout(relation, definition) AS readable FROM platform.layouts WHERE name = 'Desk: review queue'`
      )
    ).toEqual([{ readable: false }])
    // The table's owner carries the shared layouts and their own across, in one statement.
    await w.as(admin)
    expect(
      await w.affected(
        `UPDATE platform.layouts SET definition = platform.layout_renamed(definition, 'status', 'state')
          WHERE relation = 'newsroom.articles'::regclass AND platform.layout_columns(definition) @> ARRAY['status']`
      )
    ).toBe(1)
    await w.as(bob)
    expect(await sees(w, 'Desk: review queue')).toBe(1)
    await w.as(admin)
    await w.db.query(`ALTER TABLE newsroom.articles RENAME COLUMN state TO status`)
    await w.db.query(
      `UPDATE platform.layouts SET definition = platform.layout_renamed(definition, 'state', 'status') WHERE relation = 'newsroom.articles'::regclass`
    )
  })

  test('a dropped column closes them too, and nothing is left of it', async () => {
    await w.as(admin)
    await w.db.query(`ALTER TABLE newsroom.articles ADD COLUMN scratch text`)
    await w.db.query(`GRANT SELECT (scratch) ON newsroom.articles TO newsroom_reader`)
    expect(
      await save(
        w,
        articles,
        'With scratch',
        { columns: [{ column: 'title' }, { column: 'scratch' }] },
        'newsroom_reader'
      )
    ).toBe('ok')
    await w.as(bob)
    expect(await sees(w, 'With scratch')).toBe(1)
    await w.as(admin)
    await w.db.query(`ALTER TABLE newsroom.articles DROP COLUMN scratch`)
    await w.as(bob)
    expect(await sees(w, 'With scratch')).toBe(0)
    await w.as(alice)
    expect(
      await save(w, articles, 'With scratch of mine', { columns: [{ column: 'scratch' }] })
    ).toBe('ok')
    expect(await sees(w, 'With scratch of mine')).toBe(1)
  })

  test('nothing of a layout is written to platform.activity', async () => {
    await w.root()
    expect(
      await w.one(`SELECT count(*)::int FROM platform.activity WHERE table_name = 'layouts'`)
    ).toBe(0)
  })

  test('a maker who is gone leaves their shared layout, and only the owner may mend it', async () => {
    await w.root()
    await w.exec(
      `CREATE ROLE "carol@example.com" LOGIN; GRANT platform_users, newsroom_reader TO "carol@example.com"`
    )
    await w.as('carol@example.com')
    expect(
      await save(
        w,
        articles,
        'Carol: for the desk',
        { sort: [{ column: 'status' }] },
        'newsroom_reader'
      )
    ).toBe('ok')
    await w.root()
    expect(await w.state(`DROP ROLE "carol@example.com"`)).toBe('ok')
    await w.as(alice)
    expect(await sees(w, 'Carol: for the desk')).toBe(1)
    expect(
      await w.affected(`DELETE FROM platform.layouts WHERE name = 'Carol: for the desk'`)
    ).toBe(0)
    await w.as(admin)
    expect(
      await w.affected(`DELETE FROM platform.layouts WHERE name = 'Carol: for the desk'`)
    ).toBe(1)
  })
})
