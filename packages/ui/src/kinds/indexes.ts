import {
  dropIndexStatement,
  type IndexDefinition,
  indexDefinitions,
  type IndexDraft,
  indexDraftStatement,
  indexMethods,
} from '@platform/core'
import { choice, fields, flag, type Kind, ownsTable, word, words, yes } from './kind.ts'

/** The indexes of a table: the ways PostgreSQL finds rows without reading them all. */
export const indexes: Kind<IndexDefinition, IndexDraft & { columns?: string[] }> = {
  noun: 'index',
  title: 'Indexes',
  note: 'The ways PostgreSQL finds rows without reading them all.',
  read: (db, where) => indexDefinitions(db, where.schema!, where.table!),
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Index' },
    { key: 'definition', title: 'Definition' },
    { key: 'unique', title: 'Unique', render: (row) => yes(row.unique) },
  ],
  form: (where, signed) => ({
    schema: fields({
      columns: words(
        'Columns',
        signed.catalog.columns
          .filter((c) => c.schema === where.schema && c.table === where.table)
          .map((c) => c.name)
      ),
      unique: flag('Unique'),
      method: choice('Method', indexMethods),
      where: word('Only rows where, in SQL'),
      name: word('Name'),
    }),
  }),
  draft: () => ({ columns: [], method: 'btree' }),
  create: (form, where) => [
    indexDraftStatement(where.schema!, where.table!, { ...form, name: form.name || undefined }),
  ],
  remove: (row, where) => [dropIndexStatement(where.schema!, row.name)],
  may: { create: ownsTable, remove: (row) => !row.backs_constraint && !row.primary },
}
