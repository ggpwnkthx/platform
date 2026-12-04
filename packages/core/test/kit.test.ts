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
import { createTableStatements, schemaStatement } from '../src/sql/alter.ts'
import { columnSql } from '../src/sql/column.ts'
import {
  grantee,
  id,
  ident,
  InvalidName,
  lit,
  list,
  objectName,
  pgName,
  qualified,
  sql,
  stmt,
  text,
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
    expect(text(lit('hello'))).toBe("'hello'")
    expect(text(lit("it's"))).toBe("'it''s'")
    expect(text(lit(42))).toBe('42')
    expect(text(lit(1.5))).toBe('1.5')
    expect(text(lit(true))).toBe('true')
    expect(text(lit(null))).toBe('NULL')
    expect(text(lit(undefined))).toBe('NULL')
    expect(text(lit({ a: 1 }))).toBe('\'{"a":1}\'')
  })
  test('a list is its parts, held together', () => {
    expect(text(list([id('a'), id('b')]))).toBe('"a", "b"')
    expect(text(list([id('a'), id('b')], ' and '))).toBe('"a" and "b"')
    expect(text(list([]))).toBe('')
  })
  test('a statement is one text, and holds only what may be in it', () => {
    expect(stmt`ALTER TABLE ${id('newsroom', 'articles')} RENAME TO ${id('headlines')}`).toBe(
      'ALTER TABLE "newsroom"."articles" RENAME TO "headlines";'
    )
    expect(() => sql`SELECT ${'a bare string' as never}`).toThrow()
    expect(text(sql.raw('TRUE'))).toBe('TRUE')
  })
  test('a role is a name, and PUBLIC is the world', () => {
    expect(text(grantee('PUBLIC'))).toBe('PUBLIC')
    expect(text(grantee('public'))).toBe('PUBLIC')
    expect(text(grantee('newsroom_writer'))).toBe('"newsroom_writer"')
    expect(() => grantee('  ')).toThrow(InvalidName)
  })
  test('a name PostgreSQL would give is cut on a character', () => {
    expect(pgName('short')).toBe('short')
    expect(pgName('x'.repeat(70))).toHaveLength(63)
  })
})

describe('a name the platform makes', () => {
  test('has no dot in it: a name with a dot is read as two names', () => {
    expect(objectName('  articles  ', 'table')).toBe('articles')
    expect(() => objectName('a.b', 'column')).toThrow(InvalidName)
    expect(() => objectName('a.b', 'column')).toThrow(/dot/)
    expect(() => objectName('', 'table')).toThrow('Name the table.')
  })
  test('is refused where a schema, a table, a column or a rename is made', () => {
    expect(() => schemaStatement('a.b')).toThrow(InvalidName)
    expect(() => createTableStatements('newsroom', 'a.b')).toThrow(InvalidName)
    expect(() => createTableStatements('a.b', 'articles')).toThrow(InvalidName)
    expect(() => columnSql({ name: 'a.b', type: 'text' })).toThrow(InvalidName)
    expect(() => renameOf({ kind: 'table', schema: 'newsroom', name: 'old' }, 'a.b')).toThrow(
      InvalidName
    )
  })
  test('is not a role: an address is a role, and keeps its dots', () => {
    expect(text(grantee('alice.smith@example.com'))).toBe('"alice.smith@example.com"')
    expect(
      ownerOf({ kind: 'table', schema: 'newsroom', name: 'articles' }, 'a.b@example.com')
    ).toBe('ALTER TABLE "newsroom"."articles" OWNER TO "a.b@example.com";')
  })
})

describe('a name the catalog wrote', () => {
  test('is written again as the platform’s own: every part quoted', () => {
    expect(text(qualified('newsroom.articles_id_seq'))).toBe('"newsroom"."articles_id_seq"')
    expect(text(qualified('newsroom.status'))).toBe('"newsroom"."status"')
  })
  test('is read as PostgreSQL wrote it, quoted or bare', () => {
    expect(text(qualified('"My Schema"."my seq"'))).toBe('"My Schema"."my seq"')
    expect(text(qualified('"a""b".c'))).toBe('"a""b"."c"')
    expect(text(qualified('newsroom."my.type"'))).toBe('"newsroom"."my.type"')
  })
  test('that is not a name is refused', () => {
    expect(() => qualified('')).toThrow(InvalidName)
    expect(() => qualified('newsroom.')).toThrow(InvalidName)
    expect(() => qualified('.articles')).toThrow(InvalidName)
    expect(() => qualified('newsroom..articles')).toThrow(InvalidName)
  })
})

describe('the kinds of thing PostgreSQL keeps', () => {
  test('are said once: the way each is named, and what may be granted on it', () => {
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
  test('are owned by one template', () => {
    expect(ownerOf({ kind: 'schema', name: 'newsroom' }, 'owner_role')).toBe(
      'ALTER SCHEMA "newsroom" OWNER TO "owner_role";'
    )
    expect(ownerOf({ kind: 'table', schema: 'newsroom', name: 'articles' }, 'owner_role')).toBe(
      'ALTER TABLE "newsroom"."articles" OWNER TO "owner_role";'
    )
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
    expect(text(place({ kind: 'schema', name: 'newsroom' }))).toBe('"newsroom"')
    expect(text(place({ kind: 'table', schema: 'newsroom', name: 'articles' }))).toBe(
      '"newsroom"."articles"'
    )
    expect(
      text(place({ kind: 'trigger', schema: 'newsroom', table: 'articles', name: 'touch' }))
    ).toBe('"touch" ON "newsroom"."articles"')
    expect(
      text(place({ kind: 'column', schema: 'newsroom', table: 'articles', name: 'title' }))
    ).toBe('"newsroom"."articles"."title"')
  })
  test('are named by the platform, and a name is named once', () => {
    expect(named('  articles  ', 'table')).toBe('articles')
    expect(() => named('  ', 'table')).toThrow('Name the table.')
  })
})
