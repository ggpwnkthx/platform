import {
  type IndexDefinition,
  checkConstraintStatement,
  constraintsOf,
  dropConstraintStatement,
  dropIndexStatement,
  foreignKeyStatement,
  indexDraftStatement,
  indexName,
  primaryKeyStatement,
  renameConstraintStatement,
  renameIndexStatement,
  uniqueConstraintStatement,
} from '@platform/core'
import { choices, type Field } from './fields.tsx'
import type { Kind } from './kinds.ts'

/** The constraints and indexes of a table. */
export interface ConstraintRow {
  name: string
  type: string
  definition: string
  index: boolean
  validated: boolean
}

/** The kinds of constraint a table may be held by. */
export const constraintKinds = [
  'unique',
  'primary key',
  'check',
  'foreign key',
  'index',
  'unique index',
] as const

const said = (value: unknown) => String(value ?? '').trim()
/** The columns a chooser holds, several at a time, joined by commas. */
const columnsOf = (value: unknown) =>
  String(value ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean)

export const constraints: Kind<ConstraintRow> = {
  name: 'constraints',
  noun: 'constraint or index',
  title: 'Constraints and indexes',
  note: 'The constraints and indexes PostgreSQL holds the table to.',
  empty: 'This table holds no key and no rule.',
  async read(db, where, ctx) {
    const held = constraintsOf(ctx.catalog, where.schema, where.table ?? '')
    const indexes = await db.query<IndexDefinition>(
      `SELECT indexname AS name, indexdef AS definition FROM pg_indexes
        WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname`,
      [where.schema, where.table]
    )
    return [
      ...held.map((constraint) => ({
        name: constraint.name,
        type: constraint.type,
        definition: constraint.definition,
        index: false,
        validated: constraint.validated ?? true,
      })),
      ...indexes.rows.map((index: IndexDefinition) => ({
        name: index.name,
        type: 'i',
        definition: index.definition,
        index: true,
        validated: true,
      })),
    ]
  },
  key: (row) => row.name,
  columns: [
    { source: 'name', label: 'Name' },
    { source: 'type', label: 'Kind' },
    { source: 'definition', label: 'Definition' },
  ],
  fields: (ctx) => {
    const columns = ctx.catalog.columns
      .filter(
        (one) => one.schema === ctx.where.schema && one.table === ctx.where.table && one.can_select
      )
      .map((one) => [one.name, one.name] as const)
    const tables = ctx.catalog.tables
      .filter((one) => one.schema === ctx.where.schema && !one.system)
      .map((one) => [one.name, one.name] as const)
    const fields: Field[] = [
      { name: 'kind', label: 'What kind', kind: 'choice', choices: choices(...constraintKinds) },
      { name: 'name', label: 'Name (empty: the name PostgreSQL gives it)', kind: 'text' },
      {
        name: 'columns',
        label: 'The columns it is over',
        kind: 'chooser',
        choices: columns,
        many: true,
      },
      { name: 'expression', label: 'The check it tests, in SQL', kind: 'long' },
      { name: 'references', label: 'The table it points at', kind: 'chooser', choices: tables },
      {
        name: 'on_delete',
        label: 'When the row it points at goes',
        kind: 'choice',
        choices: choices('restrict', 'cascade', 'set_null'),
      },
    ]
    return fields
  },
  may: (where, ctx) =>
    !!ctx.catalog.tables.find(
      (table) => table.schema === where.schema && table.name === where.table
    )?.can_alter,
  defaults: () => ({
    kind: 'unique',
    name: '',
    columns: '',
    expression: '',
    references: '',
    on_delete: 'restrict',
  }),
  create: (form, where) => {
    const kind = said(form.kind)
    const name = said(form.name) || undefined
    const columns = columnsOf(form.columns)
    const table = where.table ?? ''
    switch (kind) {
      case 'primary key':
        return [primaryKeyStatement(where.schema, table, columns, name)]
      case 'check':
        return [
          checkConstraintStatement(
            where.schema,
            table,
            said(form.expression),
            name,
            columns.length === 1 ? columns[0] : undefined
          ),
        ]
      case 'foreign key': {
        const target = said(form.references)
        if (!target) throw new Error('Choose the table it points at.')
        if (columns.length !== 1) throw new Error('A foreign key is over one column.')
        return [
          foreignKeyStatement(
            where.schema,
            table,
            columns[0]!,
            { schema: where.schema, table: target },
            (said(form.on_delete) || 'restrict') as 'restrict' | 'cascade' | 'set_null',
            name
          ),
        ]
      }
      case 'index':
      case 'unique index':
        return [
          indexDraftStatement(where.schema, table, {
            columns,
            unique: kind === 'unique index',
            name: name || indexName(table, columns),
          }),
        ]
      default:
        return [uniqueConstraintStatement(where.schema, table, columns, name)]
    }
  },
  update: (form, where, row) => {
    const name = said(form.name)
    if (!name) throw new Error('Name it.')
    const out: string[] = []
    if (name !== row.name)
      out.push(
        row.index
          ? renameIndexStatement(where.schema, row.name, name)
          : renameConstraintStatement(where.schema, where.table ?? '', row.name, name)
      )
    return out
  },
  remove: (row, where) => [
    row.index
      ? dropIndexStatement(where.schema, row.name)
      : dropConstraintStatement(where.schema, where.table ?? '', row.name),
  ],
}
