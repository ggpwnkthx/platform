import { beforeAll, describe, expect, test } from 'bun:test'
import { admin, alice, articles, bob, layouts, refused, save, sees } from './layouts-world.ts'

let w: Awaited<ReturnType<typeof layouts>>
beforeAll(async () => {
  w = await layouts()
})

const plain = { filter: { and: [{ column: 'status', op: 'eq', value: 'review' }] } }
describe('a layout, and who may see it', () => {
  test("a personal layout is its maker's alone", async () => {
    await w.as(alice)
    expect(await save(w, articles, 'In review', plain)).toBe('ok')
    expect(
      await w.q(
        `SELECT created_by, version::int AS version, kind, shared_with FROM platform.layouts WHERE name = 'In review'`
      )
    ).toEqual([{ created_by: alice, version: 1, kind: 'grid', shared_with: null }])
    expect(await sees(w, 'In review')).toBe(1)
    await w.as(bob)
    expect(await sees(w, 'In review')).toBe(0)
    // The table's owner and the administrator do not see it either: it is nobody's but hers.
    await w.as(admin)
    expect(await sees(w, 'In review')).toBe(0)
  })

  test('the stamp keeps the maker, whatever the row says', async () => {
    await w.as(alice)
    expect(
      await w.state(
        `INSERT INTO platform.layouts (relation, name, created_by) VALUES ('newsroom.articles', 'Forged', $1)`,
        [bob]
      )
    ).toBe('ok')
    expect(await w.one(`SELECT created_by FROM platform.layouts WHERE name = 'Forged'`)).toBe(alice)
    expect(
      await w.affected(`UPDATE platform.layouts SET created_by = $1 WHERE name = 'Forged'`, [bob])
    ).toBe(1)
    expect(await w.one(`SELECT created_by FROM platform.layouts WHERE name = 'Forged'`)).toBe(alice)
  })

  test('a name of hers on the same table is hers alone', async () => {
    await w.as(alice)
    expect(refused(await save(w, articles, 'In review', plain), '23505')).toBe(true)
  })

  test('a table she holds no right on is refused, and one that is not there is refused by the cast', async () => {
    await w.as(alice)
    expect(refused(await save(w, 'crm.deals', 'Mine', {}), '42501')).toBe(true)
    expect(refused(await save(w, 'newsroom.nope', 'Mine', {}), '42P01')).toBe(true)
  })

  test('sharing needs a role she is in', async () => {
    await w.as(alice)
    expect(await save(w, articles, 'Desk: review queue', plain, 'newsroom_reader')).toBe('ok')
    const refusedSales = await save(w, articles, 'For sales', plain, 'sales')
    const refusedNobody = await save(w, articles, 'For nobody', plain, 'no_such_role')
    expect(refused(refusedSales, '42501')).toBe(true)
    // A role that does not exist is refused in the same words: no oracle on role names.
    expect(refusedNobody).toBe(refusedSales)
  })

  test('sharing with PUBLIC needs the table', async () => {
    await w.as(alice)
    expect(refused(await save(w, articles, 'For all', plain, 'public'), '42501')).toBe(true)
  })

  test('sharing with one of the platform’s own groups needs the table too', async () => {
    await w.as(alice)
    for (const group of ['platform_users', 'platform_core', 'platform_admins'])
      expect(refused(await save(w, articles, `For ${group}`, plain, group), '42501')).toBe(true)
  })

  test('publishing a default needs the table', async () => {
    await w.as(alice)
    expect(
      refused(await save(w, articles, 'Default', plain, 'newsroom_reader', true), '42501')
    ).toBe(true)
    expect(
      refused(
        await w.state(
          `UPDATE platform.layouts SET is_default = true WHERE name = 'Desk: review queue'`
        ),
        '42501'
      )
    ).toBe(true)
  })

  test('the table’s owner may mend a shared layout, and may not take it out of their sight', async () => {
    await w.as(admin)
    expect(await sees(w, 'Desk: review queue')).toBe(1)
    expect(
      await w.affected(
        `UPDATE platform.layouts SET definition = definition WHERE name = 'Desk: review queue'`
      )
    ).toBe(1)
    expect(
      refused(
        await w.state(
          `UPDATE platform.layouts SET shared_with = NULL WHERE name = 'Desk: review queue'`
        ),
        '42501'
      )
    ).toBe(true)
    expect(
      await w.q(
        `SELECT created_by, updated_by FROM platform.layouts WHERE name = 'Desk: review queue'`
      )
    ).toEqual([{ created_by: alice, updated_by: admin }])
  })

  test('the table’s owner may publish a default, and one for each audience', async () => {
    await w.as(admin)
    expect(await save(w, articles, 'Published first', plain, 'newsroom_reader', true)).toBe('ok')
    expect(
      refused(await save(w, articles, 'Another default', plain, 'newsroom_reader', true), '23505')
    ).toBe(true)
  })

  test('a default is for a role or for everyone, never for one person', async () => {
    await w.as(admin)
    expect(
      refused(
        await w.state(
          `INSERT INTO platform.layouts (relation, name, is_default) VALUES ('newsroom.articles', 'Mine alone', true)`
        ),
        '23514'
      )
    ).toBe(true)
  })

  test('the reader’s default is the one of their role, and the table’s is the last', async () => {
    await w.as(admin)
    expect(await save(w, articles, 'For everybody', plain, 'public', true)).toBe('ok')
    await w.as(bob)
    // Bob is in newsroom_reader and in sales; the role's default comes before the table's.
    expect(
      await w.one(`SELECT name FROM platform.default_layout('newsroom.articles'::regclass)`)
    ).toBe('Published first')
    // A reader who is in no role of a default sees the table's own.
    await w.root()
    await w.exec(
      `CREATE ROLE "carol@example.com" LOGIN; GRANT platform_users TO "carol@example.com";
       GRANT USAGE ON SCHEMA newsroom TO "carol@example.com";
       GRANT SELECT ON newsroom.articles TO "carol@example.com"`
    )
    await w.as('carol@example.com')
    expect(
      await w.one(`SELECT name FROM platform.default_layout('newsroom.articles'::regclass)`)
    ).toBe('For everybody')
  })

  test('between two of a reader’s roles, the name that sorts first wins', async () => {
    await w.root()
    await w.exec(
      `CREATE ROLE zed NOLOGIN; CREATE ROLE amy NOLOGIN; GRANT zed, amy TO "carol@example.com"`
    )
    await w.as(admin)
    expect(await save(w, articles, 'For amy', plain, 'amy', true)).toBe('ok')
    expect(await save(w, articles, 'For zed', plain, 'zed', true)).toBe('ok')
    await w.as('carol@example.com')
    expect(
      await w.one(`SELECT name FROM platform.default_layout('newsroom.articles'::regclass)`)
    ).toBe('For amy')
  })

  test('fifty layouts of one maker for one table, and no more', async () => {
    await w.as(bob)
    for (let at = 1; at <= 50; at++)
      expect(await save(w, 'crm.accounts', `Number ${at}`, {})).toBe('ok')
    expect(refused(await save(w, 'crm.accounts', 'Number 51', {}), '23514')).toBe(true)
    // Another maker of the same table is not held by another's fifty.
    await w.as(admin)
    expect(await save(w, 'crm.accounts', 'The administrator’s own', {})).toBe('ok')
  })
})
