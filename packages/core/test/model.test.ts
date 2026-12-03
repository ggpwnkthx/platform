import { describe, expect, test } from 'bun:test'
import {
  createRoleStatements,
  columnChange,
  membershipStatement,
  metadataRemoval,
  metadataStatement,
  parseRenderers,
  parseViews,
  policyStatement,
  renderersValue,
} from '../src/index.ts'

const places = { schema: 'newsroom', table: 'places' }

describe('policies, roles and the model', () => {
  test('a policy is written as PostgreSQL reads it', () => {
    const draft = {
      schema: 'newsroom',
      table: 'articles',
      name: 'own',
      permissive: true,
      command: 'ALL' as const,
      roles: ['newsroom_writer'],
      using: 'created_by = session_user',
      check: '',
    }
    expect(policyStatement(draft)).toBe(
      'CREATE POLICY "own" ON "newsroom"."articles" AS PERMISSIVE FOR ALL TO "newsroom_writer"\n  USING (created_by = session_user);'
    )
    expect(() => policyStatement({ ...draft, command: 'INSERT' })).toThrow('no USING')
    expect(() => policyStatement({ ...draft, command: 'SELECT', check: 'true' })).toThrow(
      'no WITH CHECK'
    )
  })
  test('a person may sign in once they belong to the platform’s users', () => {
    expect(createRoleStatements({ name: 'carol@example.com', login: true })).toEqual([
      'CREATE ROLE "carol@example.com" LOGIN;',
      'GRANT "platform_users" TO "carol@example.com";',
    ])
    expect(createRoleStatements({ name: 'editors', login: false })).toEqual([
      'CREATE ROLE "editors" NOLOGIN;',
    ])
    expect(membershipStatement({ role: 'editors', member: 'carol@example.com', admin: true })).toBe(
      'GRANT "editors" TO "carol@example.com" WITH ADMIN OPTION;'
    )
  })
  test('a column carries real constraints, and its own saying', () => {
    const statements = columnChange(places, {
      name: 'spot',
      type: 'public.geometry',
      required: true,
      indexed: true,
      note: "Where it's at",
    })
    // A column that says nothing appears everywhere, and nothing is written of it.
    expect(statements).toEqual([
      'ALTER TABLE "newsroom"."places" ADD COLUMN "spot" "public"."geometry" NOT NULL;',
      'CREATE INDEX ON "newsroom"."places" ("spot");',
      `COMMENT ON COLUMN "newsroom"."places"."spot" IS 'Where it''s at';`,
    ])
    expect(() => columnChange(places, { name: 'id', type: 'text' })).toThrow(
      'made with every table'
    )
  })
  test('metadata is written by the item’s names, and a null takes a key away', () => {
    const articles = {
      scope: 'table',
      schema: 'newsroom',
      table: 'articles',
      column: null,
    } as const
    expect(metadataStatement(articles, 'icon', 'file-text')).toContain(
      `VALUES ('table', 'newsroom', 'articles', NULL, 'icon', '"file-text"'::jsonb)`
    )
    expect(metadataRemoval(articles, 'color')).toStartWith('DELETE FROM platform.item_metadata')
  })
})

describe('what columns say', () => {
  test('views are read leniently and held to what a situation knows', () => {
    expect(
      parseViews({ list: false, row: 'readonly', filter: 'readonly', export: 'hide', junk: 3 })
    ).toEqual({
      list: 'hide',
      row: 'readonly',
      filter: 'show',
      export: 'hide',
    })
    expect(parseViews(null)).toEqual({ list: 'show', row: 'show', filter: 'show' })
  })
  test('renderers are a name, or a name and its options', () => {
    const parsed = parseRenderers({
      list: 'truncate',
      row: { renderer: 'template', options: { template: '» {value}' } },
      filter: { renderer: 'no good!' },
    })
    expect(parsed).toEqual({
      list: { renderer: 'truncate', options: {} },
      row: { renderer: 'template', options: { template: '» {value}' } },
    })
    expect(renderersValue(parsed)).toEqual({
      list: 'truncate',
      row: { renderer: 'template', options: { template: '» {value}' } },
    })
  })
})
