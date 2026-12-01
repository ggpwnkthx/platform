import {
  type Catalog,
  type ColumnDraft,
  type ColumnRow,
  checkConstraintStatement,
  columnChange,
  columnTypes,
  commentTableStatement,
  type ConstraintInfo,
  createTableStatements,
  dropColumnStatement,
  dropConstraintStatement,
  dropIndexStatement,
  dropOf,
  dropTableStatement,
  foreignKeyStatement,
  type IndexDefinition,
  indexDefinitions,
  type IndexDraft,
  indexDraftStatement,
  indexMethods,
  itemMetadata,
  keepVersionsStatement,
  onDeleteOf,
  ownerOf,
  primaryKeyStatement,
  renameTableStatement,
  type TableInfo,
  tableColumns,
  tableOf,
  type TriggerInfo,
  triggerEvents,
  triggerStatement,
  triggerTimings,
  typeNameOf,
  uniqueConstraintStatement,
  viewModes,
} from '@platform/core'
import type { Signed } from '../session/session.ts'
import { choice, fields, flag, type Kind, type Place, word, words } from './kind.ts'

const table = (signed: Signed, where: Place) =>
  tableOf(signed.catalog, where.schema ?? '', where.table ?? '')
const ownsTable = (where: Place, signed: Signed) => !!table(signed, where)?.can_alter
const ownsSchema = (where: Place, signed: Signed) =>
  !!signed.catalog.schemas.find((s) => s.name === where.schema)?.can_alter
const yes = (value: boolean) => (value ? 'yes' : '')
const list = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map((one) => one.trim())
    .filter(Boolean)

/** The types a column may be: PostgreSQL's common ones, and the schema's own. */
const typeChoices = (catalog: Catalog) => [
  ...Object.keys(columnTypes),
  ...catalog.types.filter((t) => t.kind !== 'base').map((t) => t.name),
]
const tableChoices = (catalog: Catalog, schema: string) =>
  catalog.tables.filter((t) => t.schema === schema).map((t) => t.name)

// ----------------------------------------------------------------------------------- tables

export const tables: Kind<
  TableInfo,
  { name: string; note: string; owner: string; versions: boolean }
> = {
  noun: 'table',
  title: 'Tables',
  note: 'A new table is made with an id, its stamps, row security on, and the versions of its rows kept.',
  read: async (_db, where, signed) =>
    signed.catalog.tables.filter((t) => t.schema === where.schema),
  key: (row) => row.name,
  open: (row) => ({
    to: '/admin/schemas/$schema',
    params: { schema: row.schema },
    search: (prev: Record<string, unknown>) => ({ ...prev, table: row.name, part: undefined }),
  }),
  columns: [
    { key: 'name', title: 'Table' },
    { key: 'owner', title: 'Owner' },
    {
      key: 'rls',
      title: 'Row security',
      render: (row) => (row.rls ? (row.force_rls ? 'forced' : 'on') : 'off'),
    },
    {
      key: 'keeps_versions',
      title: 'Versions',
      render: (row) => (row.kind !== 'r' ? '' : row.keeps_versions ? 'kept' : 'not kept'),
    },
    { key: 'comment', title: 'Note' },
  ],
  form: (_where, signed, row) => ({
    schema: fields(
      {
        name: word('Name'),
        note: word('Note'),
        ...(row
          ? {
              owner: choice(
                'Owner',
                signed.catalog.roles.map((r) => r.name)
              ),
            }
          : {}),
        // Versions are kept from the first row of a new table; one made another way can start.
        ...(row?.kind === 'r'
          ? {
              versions: flag('Keep the versions of its rows', {
                readOnly: row.keeps_versions,
                description: row.keeps_versions
                  ? 'Every write keeps the version it ends.'
                  : 'It needs a unique uuid id. Its stamp columns are added if it lacks them.',
              }),
            }
          : {}),
      },
      ['name']
    ),
    uiSchema: { note: { 'ui:widget': 'textarea' } },
  }),
  draft: (_where, row) => ({
    name: row?.name ?? '',
    note: row?.comment ?? '',
    owner: row?.owner ?? '',
    versions: row?.keeps_versions ?? true,
  }),
  create: (form, where) => [
    ...createTableStatements(where.schema!, form.name),
    ...(form.note ? [commentTableStatement(where.schema!, form.name, form.note)] : []),
  ],
  change: (form, row, where) => [
    ...(form.name !== row.name
      ? [renameTableStatement(where.schema!, row.name, form.name, row.kind)]
      : []),
    ...((form.note ?? '') !== (row.comment ?? '')
      ? [commentTableStatement(where.schema!, form.name, form.note ?? '', row.kind)]
      : []),
    ...(form.owner && form.owner !== row.owner
      ? [ownerOf({ kind: 'table', schema: where.schema!, name: form.name }, form.owner)]
      : []),
    ...(form.versions && !row.keeps_versions && row.kind === 'r'
      ? [keepVersionsStatement(where.schema!, form.name)]
      : []),
  ],
  remove: (row, where) => [dropTableStatement(where.schema!, row.name, row.kind)],
  may: { create: ownsSchema, change: (row) => row.can_alter, remove: (row) => row.can_alter },
}

// ---------------------------------------------------------------------------------- columns

type ColumnForm = ColumnDraft & { choices?: string[] }
export const columns: Kind<ColumnRow, ColumnForm> = {
  noun: 'column',
  title: 'Columns',
  note: 'Its type, default and constraints are PostgreSQL’s; its display name and where it shows are metadata.',
  async read(db, where, signed) {
    const schema = where.schema!
    const name = where.table!
    const said = await itemMetadata(db, schema, name)
    const of = (one: { schema: string; table: string }) =>
      one.schema === schema && one.table === name
    return tableColumns(signed.catalog, schema, name, said, signed.presentations)
      .filter((column) => column.column)
      .map((column) => {
        const info = column.column!
        return {
          name: column.name,
          label: column.label,
          type_name: info.type,
          required: info.required,
          system: column.system,
          computed: column.computed,
          default: info.default,
          note: info.comment,
          choices: column.choices,
          relation: column.relation
            ? {
                schema: column.relation.target_schema,
                table: column.relation.target_table,
                column: column.relation.target_column,
                on_delete: column.relation.on_delete,
              }
            : null,
          views: column.views,
          renderers: column.renderers,
          said: said.filter((one) => one.scope === 'column' && one.column_name === column.name),
          unique: signed.catalog.constraints.some(
            (c) => of(c) && c.type === 'u' && c.columns.length === 1 && c.columns[0] === column.name
          ),
          indexed: signed.catalog.indexes.some(
            (i) => of(i) && !i.primary && i.columns.length === 1 && i.columns[0] === column.name
          ),
          identity: info.identity,
          generated: info.generated,
        }
      })
  },
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Column' },
    { key: 'label', title: 'Shown as' },
    { key: 'type_name', title: 'Type' },
    { key: 'required', title: 'Required', render: (row) => yes(row.required) },
    { key: 'default', title: 'Default' },
    {
      key: 'relation',
      title: 'Points at',
      render: (row) => (row.relation ? `${row.relation.table}` : ''),
    },
  ],
  form: (where, signed, row) => {
    const views = Object.fromEntries(
      ['list', 'row', 'filter'].map((situation) => [
        situation,
        choice(`In the ${situation}`, viewModes),
      ])
    )
    return {
      schema: fields(
        {
          name: word('Name'),
          type: choice('Type', typeChoices(signed.catalog)),
          display_name: word('Shown as'),
          required: flag('Required (NOT NULL)'),
          unique: flag('Unique'),
          indexed: flag('Indexed'),
          default: word('Default, in SQL'),
          relation: choice('Points at a row of', tableChoices(signed.catalog, where.schema!)),
          onDelete: choice('When that row goes', ['restrict', 'cascade', 'set_null']),
          ...(row
            ? {}
            : {
                identity: flag('Numbered by PostgreSQL'),
                generated: word('Generated from the row, in SQL'),
                choices: words('Only these values'),
                min: { type: 'number', title: 'The least' },
                max: { type: 'number', title: 'The greatest' },
                maxLength: { type: 'integer', title: 'The longest' },
              }),
          note: word('Note'),
          views: { type: 'object', title: 'Where it shows', properties: views },
        },
        ['name', 'type']
      ),
      uiSchema: { note: { 'ui:widget': 'textarea' } },
    }
  },
  draft: (_where, row) =>
    row
      ? {
          name: row.name,
          type: typeNameOf(row.type_name),
          display_name: row.label === row.name ? '' : row.label,
          required: row.required,
          unique: !!row.unique,
          indexed: !!row.indexed,
          default: row.default ?? '',
          relation: row.relation?.table ?? undefined,
          onDelete: onDeleteOf(row.relation?.on_delete),
          note: row.note ?? '',
          views: { list: 'show', row: 'show', filter: 'show', ...row.views },
          renderers: row.renderers,
          identity: !!row.identity,
          generated: row.generated ?? '',
          choices: row.choices ?? undefined,
          min: row.min,
          max: row.max,
          maxLength: row.maxLength,
        }
      : { name: '', type: 'text', views: { list: 'show', row: 'show', filter: 'show' } },
  create: (form, where) => columnChange({ schema: where.schema!, table: where.table }, form),
  change: (form, row, where) =>
    columnChange({ schema: where.schema!, table: where.table }, form, row),
  remove: (row, where) => [dropColumnStatement(where.schema!, where.table!, row.name)],
  may: {
    create: ownsTable,
    change: (row, signed) => !row.system && signed.catalog.tables.some((t) => t.can_alter),
    remove: (row) => !row.system,
  },
}

// ------------------------------------------------------------------------------ constraints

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
    const { schema, table } = where as Required<Pick<Place, 'schema' | 'table'>>
    const name = form.name?.trim() || undefined
    if (form.kind === 'check')
      return [checkConstraintStatement(schema, table, form.expression ?? '', name)]
    if (form.kind === 'foreign key')
      return [
        foreignKeyStatement(
          schema,
          table,
          list(form.columns)[0] ?? '',
          { schema, table: form.target ?? '' },
          (form.onDelete as 'restrict') ?? 'restrict',
          name
        ),
      ]
    return [
      (form.kind === 'primary key' ? primaryKeyStatement : uniqueConstraintStatement)(
        schema,
        table,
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

// ---------------------------------------------------------------------------------- indexes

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

// --------------------------------------------------------------------------------- triggers

type TriggerForm = {
  name: string
  timing: string
  events: string[]
  row: boolean
  function: string
  when?: string
}
export const triggers: Kind<TriggerInfo, TriggerForm> = {
  noun: 'trigger',
  title: 'Triggers',
  note: 'What runs when a row is written. The platform’s own write the stamps and the history.',
  read: async (_db, where, signed) =>
    signed.catalog.triggers.filter(
      (t) => t.schema === where.schema && (!where.table || t.table === where.table)
    ),
  key: (row) => `${row.table}.${row.name}`,
  columns: [
    { key: 'name', title: 'Trigger' },
    { key: 'table', title: 'Table' },
    { key: 'function', title: 'Function' },
    { key: 'enabled', title: 'Enabled', render: (row) => yes(row.enabled) },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        name: word('Name'),
        timing: choice('When', triggerTimings),
        events: words('On', triggerEvents),
        row: flag('For each row'),
        function: choice(
          'Function',
          signed.catalog.routines.filter((r) => r.returns === 'trigger').map((r) => r.signature)
        ),
        when: word('Only when, in SQL'),
      },
      ['name', 'timing', 'events', 'function']
    ),
  }),
  draft: () => ({ name: '', timing: 'BEFORE', events: ['UPDATE'], row: true, function: '' }),
  create: (form, where) => [
    triggerStatement({
      schema: where.schema!,
      table: where.table!,
      ...form,
      timing: form.timing as 'BEFORE',
    }),
  ],
  remove: (row) => [
    dropOf({ kind: 'trigger', schema: row.schema, table: row.table, name: row.name }),
  ],
  may: { create: ownsTable, remove: (row) => !row.name.startsWith('platform_') },
}
