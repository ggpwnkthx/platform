import { beforeAll, describe, expect, test } from 'bun:test'
import { admin, alice, articles, bob, layouts, refused, save, sees } from './layouts-world.ts'

let w: Awaited<ReturnType<typeof layouts>>
beforeAll(async () => {
  w = await layouts()
})

/** The five ways a definition may name a column. */
const places: Record<string, object> = {
  filter: {
    filter: {
      and: [
        { column: 'status', op: 'eq', value: 'review' },
        { or: [{ column: 'internal_notes', op: 'contains', value: 'embargo until Friday' }] },
      ],
    },
  },
  sort: { sort: [{ column: 'internal_notes' }] },
  group: { group: { column: 'internal_notes' } },
  columns: {
    columns: [
      { column: 'title', width: 320 },
      { column: 'internal_notes', hidden: true },
    ],
  },
  options: { options: { stack: { column: 'internal_notes' }, cover: null } },
}

describe('the columns a layout names', () => {
  test('the hidden column of the table is not alice’s to read', async () => {
    await w.as(alice)
    expect(
      await w.one(`SELECT has_column_privilege('newsroom.articles', 'internal_notes', 'SELECT')`)
    ).toBe(false)
    // The name itself is not a secret: the catalog lists it, and says it may not be read.
    expect(
      await w.q(
        `SELECT name, can_select FROM platform.catalog_columns WHERE schema = 'newsroom' AND "table" = 'articles' AND name = 'internal_notes'`
      )
    ).toEqual([{ name: 'internal_notes', can_select: false }])
    // What the owner said of it stays hidden too.
    expect(
      await w.one(
        `SELECT count(*)::int FROM platform.item_metadata WHERE column_name = 'internal_notes'`
      )
    ).toBe(0)
  })

  test('a shared layout that names it is not returned at all', async () => {
    await w.as(admin)
    for (const [place, definition] of Object.entries(places))
      expect(await save(w, articles, `Legal: ${place}`, definition, 'newsroom_reader')).toBe('ok')
    expect(
      await w.one(`SELECT count(*)::int FROM platform.layouts WHERE name LIKE 'Legal:%'`)
    ).toBe(5)
    for (const who of [alice, bob]) {
      await w.as(who)
      expect(
        await w.one(`SELECT count(*)::int FROM platform.layouts WHERE name LIKE 'Legal:%'`)
      ).toBe(0)
    }
  })

  test('nor by asking for the value, nor by an error, nor by the name', async () => {
    await w.as(alice)
    expect(
      await w.one(
        `SELECT count(*)::int FROM platform.layouts WHERE definition::text LIKE '%embargo%'`
      )
    ).toBe(0)
    expect(
      await w.state(
        `SELECT count(*) FROM platform.layouts WHERE 1 / (CASE WHEN definition::text LIKE '%embargo%' THEN 0 ELSE 1 END) = 1`
      )
    ).toBe('ok')
    // The name is free to use: it is a name of hers, not of theirs.
    expect(await save(w, articles, 'Legal: filter', {})).toBe('ok')
    expect(
      await w.affected(
        `UPDATE platform.layouts SET name = name WHERE definition::text LIKE '%embargo%'`
      )
    ).toBe(0)
    expect(
      await w.affected(`DELETE FROM platform.layouts WHERE definition::text LIKE '%embargo%'`)
    ).toBe(0)
  })

  test('she may still write one that names it: it tells her nothing', async () => {
    await w.as(alice)
    expect(await save(w, articles, 'Guess', { sort: [{ column: 'internal_notes' }] })).toBe('ok')
    expect(
      await w.one(
        `SELECT platform.reads_layout(relation, definition) FROM platform.layouts WHERE name = 'Guess'`
      )
    ).toBe(false)
  })

  test('a definition not written by the rule is closed too', async () => {
    await w.as(admin)
    const offRule: Record<string, object> = {
      'a plain list': { hidden: ['internal_notes'] },
      'a key': { widths: { title: 320, internal_notes: 200 } },
      'another key’s value': { options: { stack_by: 'internal_notes' } },
    }
    for (const [how, definition] of Object.entries(offRule))
      expect(await save(w, articles, `Off the rule: ${how}`, definition, 'newsroom_reader')).toBe(
        'ok'
      )
    expect(
      await save(
        w,
        articles,
        'Off the rule: control',
        { options: { stack_by: 'status' }, hidden: ['word_count'] },
        'newsroom_reader'
      )
    ).toBe('ok')
    await w.as(alice)
    expect(
      await w.q(`SELECT name FROM platform.layouts WHERE name LIKE 'Off the rule:%' ORDER BY 1`)
    ).toEqual([{ name: 'Off the rule: control' }])
  })

  test('a GRANT opens it on the next statement, and a REVOKE closes it', async () => {
    await w.root()
    await w.db.query(`GRANT SELECT (internal_notes) ON newsroom.articles TO "alice@example.com"`)
    await w.as(alice)
    expect(
      await w.one(
        `SELECT count(*)::int FROM platform.layouts WHERE name LIKE 'Legal:%' AND created_by <> session_user`
      )
    ).toBe(5)
    await w.root()
    await w.db.query(`REVOKE SELECT (internal_notes) ON newsroom.articles FROM "alice@example.com"`)
    await w.as(alice)
    expect(
      await w.one(
        `SELECT count(*)::int FROM platform.layouts WHERE name LIKE 'Legal:%' AND created_by <> session_user`
      )
    ).toBe(0)
  })
})

describe('a condition through a link table', () => {
  const through = {
    filter: { and: [{ table: 'newsroom.article_tags', column: 'tag', op: 'eq', value: 3 }] },
  }

  test('is asked of that table, and not of the table the layout is of', async () => {
    await w.as(admin)
    expect(await save(w, articles, 'Through the link table', through, 'newsroom_reader')).toBe('ok')
    await w.as(bob)
    expect(await sees(w, 'Through the link table')).toBe(1)
  })

  test('and closes when the reader may not read the link table’s column', async () => {
    await w.root()
    await w.db.query(`REVOKE SELECT ON newsroom.article_tags FROM newsroom_reader`)
    await w.as(bob)
    expect(await sees(w, 'Through the link table')).toBe(0)
    // The maker still sees it: it is her own words.
    await w.as(alice)
    expect(await save(w, articles, 'Through it, mine', through)).toBe('ok')
    expect(await sees(w, 'Through it, mine')).toBe(1)
    await w.root()
    await w.db.query(`GRANT SELECT ON newsroom.article_tags TO newsroom_reader`)
    await w.as(bob)
    expect(await sees(w, 'Through the link table')).toBe(1)
  })

  test('a table that is not there closes it too', async () => {
    await w.as(admin)
    expect(
      await save(
        w,
        articles,
        'Through a table that is gone',
        { filter: { and: [{ table: 'newsroom.nope', column: 'x', op: 'eq', value: 1 }] } },
        'newsroom_reader'
      )
    ).toBe('ok')
    await w.as(bob)
    expect(await sees(w, 'Through a table that is gone')).toBe(0)
  })

  test('a refused layout says so', async () => {
    await w.as(alice)
    expect(refused(await save(w, 'crm.deals', 'Not mine', through), '42501')).toBe(true)
  })
})
