import {
  checkConstraintStatement,
  type ConstraintInfo,
  dropConstraintStatement,
  foreignKeyStatement,
  primaryKeyStatement,
  uniqueConstraintStatement,
} from '@platform/core'
import { choice, fields, type Kind, ownsTable, tableChoices, word, words } from './kind.ts'

const constraintTypes = {
  u: 'unique',
  p: 'primary key',
  c: 'check',
  f: 'foreign key',
  x: 'exclusion',
  n: 'not null',
}
type ConstraintForm = {
  kind: string
  name?: string
  columns?: string[]
  expression?: string
  target?: string
  onDelete?: string
}

/** What a form holds as a list, however the reader wrote it. */
const list = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map((one) => one.trim())
    .filter(Boolean)

/** The constraints of a table: the rules PostgreSQL keeps about its rows. */
export const constraints: Kind<ConstraintInfo, ConstraintForm> = {
  noun: 'constraint',
  title: 'Constraints',
  note: 'The rules PostgreSQL keeps about the rows: every write is held to them.',
  read: async (_db, where, signed) =>
    signed.catalog.constraints.filter(
      (c) => c.schema === where.schema && c.table === where.table && c.type !== 'n'
    ),
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Constraint' },
    {
      key: 'type',
      title: 'Kind',
      render: (row) => constraintTypes[row.type as keyof typeof constraintTypes] ?? row.type,
    },
    { key: 'definition', title: 'Definition' },
  ],
  form: (where, signed) => {
    const names = signed.catalog.columns
      .filter((c) => c.schema === where.schema && c.table === where.table)
      .map((c) => c.name)
    return {
      schema: fields(
        {
          kind: choice('Kind', ['unique', 'primary key', 'check', 'foreign key']),
          name: word('Name', { description: 'PostgreSQL names it when this is left empty.' }),
          columns: words('Columns', names),
          expression: word('Check, in SQL'),
          target: choice('Points at', tableChoices(signed.catalog, where.schema!)),
          onDelete: choice('When that row goes', ['restrict', 'cascade', 'set_null']),
        },
        ['kind']
      ),
    }
  },
  draft: () => ({ kind: 'unique', columns: [] }),
  create(form, where) {
    const { schema, table } = where
    const name = form.name?.trim() || undefined
    if (form.kind === 'check')
      return [checkConstraintStatement(schema!, table!, form.expression ?? '', name)]
    if (form.kind === 'foreign key')
      return [
        foreignKeyStatement(
          schema!,
          table!,
          list(form.columns)[0] ?? '',
          { schema: schema!, table: form.target ?? '' },
          (form.onDelete as 'restrict') ?? 'restrict',
          name
        ),
      ]
    return [
      (form.kind === 'primary key' ? primaryKeyStatement : uniqueConstraintStatement)(
        schema!,
        table!,
        list(form.columns),
        name
      ),
    ]
  },
  remove: (row, where) => [dropConstraintStatement(where.schema!, where.table!, row.name)],
  may: {
    create: ownsTable,
    remove: (_row, signed) => signed.catalog.tables.some((t) => t.can_alter),
  },
}
