import { describe, expect, test } from 'bun:test'
import {
  checkConstraintStatement,
  columnChange,
  foreignKeyStatement,
  uniqueConstraintStatement,
} from '../src/index.ts'

const articles = { schema: 'newsroom', table: 'articles' }

describe('the statements a constraint is written as', () => {
  test('a unique key is named as PostgreSQL names it', () => {
    const statement = uniqueConstraintStatement('newsroom', 'articles', ['title'])
    expect(statement).toContain('ADD CONSTRAINT "articles_title_key" UNIQUE ("title")')
  })
  test('a pair is one key, and is named after both of its columns', () => {
    const statement = uniqueConstraintStatement('newsroom', 'article_tags', ['article', 'tag'])
    expect(statement).toContain(
      'ADD CONSTRAINT "article_tags_article_tag_key" UNIQUE ("article", "tag")'
    )
  })
  test('a foreign key says where it points and what happens when that row goes', () => {
    const statement = foreignKeyStatement('newsroom', 'articles', 'section', {
      schema: 'newsroom',
      table: 'sections',
    })
    expect(statement).toContain('ADD CONSTRAINT "articles_section_fkey" FOREIGN KEY ("section")')
    expect(statement).toContain('REFERENCES "newsroom"."sections" (id) ON DELETE RESTRICT')
  })
  test('a check is the owner’s own SQL, and is named after its table', () => {
    expect(checkConstraintStatement('newsroom', 'articles', 'word_count >= 0')).toContain(
      'ADD CONSTRAINT "articles_check" CHECK (word_count >= 0)'
    )
  })
  test('a column may not be empty, and may be again', () => {
    const title = {
      name: 'title',
      label: 'title',
      type_name: 'text',
      required: false,
      system: false,
      computed: false,
      views: {},
      renderers: {},
      said: [],
    }
    const draft = { name: 'title', type: 'text', views: {}, renderers: {} }
    expect(columnChange(articles, { ...draft, required: true }, title)).toEqual([
      'ALTER TABLE "newsroom"."articles" ALTER COLUMN "title" SET NOT NULL;',
    ])
    expect(columnChange(articles, draft, { ...title, required: true })).toEqual([
      'ALTER TABLE "newsroom"."articles" ALTER COLUMN "title" DROP NOT NULL;',
    ])
  })
  test('a column that points at another is indexed', () => {
    const statements = columnChange(articles, {
      name: 'section',
      type: 'uuid',
      relation: 'sections',
    })
    expect(statements.some((one) => one.includes('FOREIGN KEY ("section")'))).toBe(true)
    expect(statements).toContain('CREATE INDEX ON "newsroom"."articles" ("section");')
  })
})
