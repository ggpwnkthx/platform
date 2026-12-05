import {
  type Catalog,
  type ColumnDraft,
  type ColumnRow,
  columnChange,
  columnMetadata,
  columnTypes,
  dropColumnStatement,
  onDeleteOf,
  tableColumns,
  typeNameOf,
  viewModes,
} from '@platform/core'
import {
  choice,
  fields,
  flag,
  type Kind,
  ownsTable,
  tableChoices,
  word,
  words,
  yes,
} from './kind.ts'

/** The types a column may be: PostgreSQL's common ones, and the schema's own. */
const typeChoices = (catalog: Catalog) => [
  ...Object.keys(columnTypes),
  ...catalog.types.filter((t) => t.kind !== 'base').map((t) => t.name),
]

type ColumnForm = ColumnDraft & { choices?: string[] }

/** The columns of a table: PostgreSQL's own type, default and constraints, and the platform's metadata. */
export const columns: Kind<ColumnRow, ColumnForm> = {
  noun: 'column',
  title: 'Columns',
  note: 'Its type, default and constraints are PostgreSQL’s; its display name and where it shows are metadata.',
  async read(db, where, signed) {
    const schema = where.schema!
    const name = where.table!
    const said = await columnMetadata(db, schema, name)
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
          said: said.filter((one) => one.column_name === column.name),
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
