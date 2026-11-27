import { describe, expect, test } from 'bun:test'
import {
  commentOn,
  dropOf,
  kinds,
  kindName,
  named,
  ownerOf,
  place,
  renameOf,
} from '../src/sql/kinds.ts'
import {
  grantee,
  id,
  ident,
  InvalidName,
  lit,
  list,
  pgName,
  qualified,
  sql,
  stmt,
} from '../src/sql/kit.ts'

describe('the kit that writes the SQL', () => {
  test('a name is quoted, and a qualified one is quoted part by part', () => {
    expect(ident('alice@example.com')).toBe('"alice@example.com"')
    expect(ident('a"b', 'c')).toBe('"a""b"."c"')
    expect(() => ident('')).toThrow(InvalidName)
    expect(() => ident('x'.repeat(64))).toThrow(InvalidName)
    expect(() => ident('a\0b')).toThrow(InvalidName)
  })
  test('a value is a number, a word in quotes, or nothing at all', () => {
    expect(lit('hello').text).toBe("'hello'")
    expect(lit("it's").text).toBe("'it''s'")
    expect(lit(42).text).toBe('42')
    expect(lit(1.5).text).toBe('1.5')
    expect(lit(true).text).toBe('true')
    expect(lit(null).text).toBe('NULL')
    expect(lit(undefined).text).toBe('NULL')
    expect(lit({ a: 1 }).text).toBe('\'{"a":1}\'')
  })
  test('a list is its parts, held together', () => {
    expect(list([id('a'), id('b')]).text).toBe('"a", "b"')
    expect(list([id('a'), id('b')], ' and ').text).toBe('"a" and "b"')
    expect(list([]).text).toBe('')
  })
  test('a statement is one text, and holds only what may be in it', () => {
    expect(stmt`ALTER TABLE ${id('newsroom', 'articles')} RENAME TO ${id('headlines')}`).toBe(
      'ALTER TABLE "newsroom"."articles" RENAME TO "headlines";'
    )
    expect(() => sql`SELECT ${'a bare string' as never}`).toThrow()
    expect(sql.raw('TRUE').text).toBe('TRUE')
  })
  test('a role is a name, and PUBLIC is the world', () => {
    expect(grantee('PUBLIC').text).toBe('PUBLIC')
    expect(grantee('public').text).toBe('PUBLIC')
    expect(grantee('newsroom_writer').text).toBe('"newsroom_writer"')
    expect(() => grantee('  ')).toThrow(InvalidName)
  })
  test('a name PostgreSQL would give is cut on a character', () => {
    expect(pgName('short')).toBe('short')
    expect(pgName('x'.repeat(70))).toHaveLength(63)
  })
})

describe('a name the catalog wrote', () => {
  test('is written again as the platform’s own: every part quoted', () => {
    expect(qualified('newsroom.articles_id_seq').text).toBe('"newsroom"."articles_id_seq"')
    expect(qualified('newsroom.status').text).toBe('"newsroom"."status"')
  })
  test('is read as PostgreSQL wrote it, quoted or bare', () => {
    expect(qualified('"My Schema"."my seq"').text).toBe('"My Schema"."my seq"')
    expect(qualified('"a""b".c').text).toBe('"a""b"."c"')
    expect(qualified('newsroom."my.type"').text).toBe('"newsroom"."my.type"')
  })
  test('that is not a name is refused', () => {
    expect(() => qualified('')).toThrow(InvalidName)
    expect(() => qualified('newsroom.')).toThrow(InvalidName)
    expect(() => qualified('.articles')).toThrow(InvalidName)
    expect(() => qualified('newsroom..articles')).toThrow(InvalidName)
  })
})

describe('the kinds of thing PostgreSQL keeps', () => {
  test('are said once: the word, the way it is named, and what may be done to it', () => {
    expect(kinds.table.word).toBe('TABLE')
    expect(kinds['materialized view'].word).toBe('MATERIALIZED VIEW')
    expect(kinds.sequence.privileges).toEqual(['USAGE', 'SELECT', 'UPDATE'])
    expect(kinds.function.by).toBe('signature')
    expect(kinds.policy.by).toBe('on')
    expect(kinds.column.by).toBe('part')
    expect(kindName('v')).toBe('view')
    expect(kindName('m')).toBe('materialized view')
    expect(kindName('r')).toBe('table')
  })
  test('are renamed by one template, for all of them', () => {
    expect(renameOf({ kind: 'schema', name: 'old' }, 'new')).toBe(
      'ALTER SCHEMA "old" RENAME TO "new";'
    )
    expect(renameOf({ kind: 'table', schema: 'newsroom', name: 'old' }, 'new')).toBe(
      'ALTER TABLE "newsroom"."old" RENAME TO "new";'
    )
    expect(
      renameOf({ kind: 'column', schema: 'newsroom', table: 'articles', name: 'old' }, 'new')
    ).toBe('ALTER TABLE "newsroom"."articles" RENAME COLUMN "old" TO "new";')
    expect(
      renameOf({ kind: 'policy', schema: 'newsroom', table: 'articles', name: 'old' }, 'new')
    ).toBe('ALTER POLICY "old" ON "newsroom"."articles" RENAME TO "new";')
    expect(() => renameOf({ kind: 'schema', name: 'old' }, '  ')).toThrow('Name the schema.')
  })
  test('are owned by one template, and a kind without an owner says so', () => {
    expect(ownerOf({ kind: 'schema', name: 'newsroom' }, 'owner_role')).toBe(
      'ALTER SCHEMA "newsroom" OWNER TO "owner_role";'
    )
    expect(ownerOf({ kind: 'table', schema: 'newsroom', name: 'articles' }, 'owner_role')).toBe(
      'ALTER TABLE "newsroom"."articles" OWNER TO "owner_role";'
    )
    expect(() =>
      ownerOf({ kind: 'policy', schema: 'newsroom', table: 't', name: 'p' }, 'x')
    ).toThrow('no owner of its own')
  })
  test('are commented on by one template, and an empty comment takes it away', () => {
    expect(commentOn({ kind: 'table', schema: 'newsroom', name: 'articles' }, 'a note')).toBe(
      'COMMENT ON TABLE "newsroom"."articles" IS \'a note\';'
    )
    expect(commentOn({ kind: 'table', schema: 'newsroom', name: 'articles' }, '')).toBe(
      'COMMENT ON TABLE "newsroom"."articles" IS NULL;'
    )
    expect(
      commentOn({ kind: 'column', schema: 'newsroom', table: 'articles', name: 'title' }, 'n')
    ).toBe('COMMENT ON COLUMN "newsroom"."articles"."title" IS \'n\';')
  })
  test('are dropped by one template, and a part of a table is dropped from it', () => {
    expect(dropOf({ kind: 'schema', name: 'newsroom' })).toBe('DROP SCHEMA "newsroom";')
    expect(dropOf({ kind: 'sequence', schema: 'newsroom', name: 's' })).toBe(
      'DROP SEQUENCE "newsroom"."s";'
    )
    expect(
      dropOf({ kind: 'policy', schema: 'newsroom', table: 't', name: 'p' }, { ifExists: true })
    ).toBe('DROP POLICY IF EXISTS "p" ON "newsroom"."t";')
    expect(dropOf({ kind: 'column', schema: 'newsroom', table: 't', name: 'c' })).toBe(
      'ALTER TABLE "newsroom"."t" DROP COLUMN "c";'
    )
    expect(dropOf({ kind: 'function', name: 'newsroom.f(text)' })).toBe(
      'DROP FUNCTION newsroom.f(text);'
    )
  })
  test('are named as a statement about them names them', () => {
    expect(place({ kind: 'schema', name: 'newsroom' }).text).toBe('"newsroom"')
    expect(place({ kind: 'table', schema: 'newsroom', name: 'articles' }).text).toBe(
      '"newsroom"."articles"'
    )
    expect(
      place({ kind: 'trigger', schema: 'newsroom', table: 'articles', name: 'touch' }).text
    ).toBe('"touch" ON "newsroom"."articles"')
    expect(
      place({ kind: 'column', schema: 'newsroom', table: 'articles', name: 'title' }).text
    ).toBe('"newsroom"."articles"."title"')
  })
  test('are named by the platform, and a name is named once', () => {
    expect(named('  articles  ', 'table')).toBe('articles')
    expect(() => named('  ', 'table')).toThrow('Name the table.')
  })
})
