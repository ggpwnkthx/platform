import { relationOperators, type Operator } from './rows/query.ts'
import {
  choicesOf,
  columnsOf,
  kindOf,
  type Kind,
  labelColumn,
  relationOf,
  tableOf,
} from './catalog/labels.ts'
import { inboundRelations, isJoinTable, joinSide, joinsOf } from './catalog/relations.ts'
import type { Catalog, ColumnInfo, RelationInfo } from './catalog/types.ts'
import {
  type ColumnRenderers,
  type ColumnViews,
  everyView,
  indexColumns,
  type MetadataRow,
  type PresentationIndex,
  presentationOf,
} from './metadata.ts'
import type { RelationPath, RelationReach } from './rows/query.ts'
import { siteType } from './site-types.ts'
import { systemColumns } from './sql/column.ts'

/**
 * A column of a table as the interface meets it: a column PostgreSQL holds, as the catalog
 * and its own metadata describe it, or a relation read as rows — the rows a join table links
 * the row to, and the rows of other tables that point at it.
 */
export interface TableColumn {
  name: string
  label: string
  /** The column PostgreSQL holds. A relation read as rows has none. */
  column: ColumnInfo | null
  kind: Kind
  /** The type the column is read as, where the site reads its type as another. */
  read?: string
  relation?: RelationInfo
  link?: { kind: 'links' | 'children'; path: RelationPath }
  choices: string[] | null
  /** One of the six columns every table is made with. */
  system: boolean
  /** Written by PostgreSQL itself: shown, never offered as an input. */
  computed: boolean
  views: ColumnViews
  renderers: ColumnRenderers
}

/** A name as words: `tenant_id` is "Tenant", `created_at` is "Created at". */
export const humanized = (name: string) => {
  const words = name.replace(/_id$/, '').replace(/_/g, ' ').trim()
  return words ? words[0]!.toUpperCase() + words.slice(1) : name
}

export function tableColumns(
  catalog: Catalog,
  schema: string,
  table: string,
  rows: readonly MetadataRow[] = [],
  presentations: PresentationIndex = {}
): TableColumn[] {
  const said = indexColumns(rows)
  const columns: TableColumn[] = columnsOf(catalog, schema, table).map((column) => ({
    name: column.name,
    label: said[column.name]?.label ?? humanized(column.name),
    column,
    kind: kindOf(column.type),
    read: siteType(column.type)?.read,
    relation: relationOf(catalog, schema, table, column.name),
    choices: choicesOf(catalog, schema, table, column.name),
    system: systemColumns.includes(column.name),
    computed: !!column.generated || !!column.identity,
    views: said[column.name]?.views ?? everyView,
    renderers: said[column.name]?.renderers ?? {},
  }))
  // A relation does not take the name of a column, or of another relation.
  const names = new Set(columns.map((column) => column.name))
  const named = (name: string) => {
    let candidate = name
    for (let count = 2; names.has(candidate); count++) candidate = `${name}_${count}`
    names.add(candidate)
    return candidate
  }
  /** A relation read as rows, known by the table its rows are of, or by the table named. */
  const rowsOf = (
    kind: 'links' | 'children',
    path: RelationPath,
    known = { schema: path.target_schema, table: path.target_table }
  ): TableColumn => ({
    name: named(known.table),
    label:
      presentationOf(presentations, known.schema, known.table).displayName ??
      humanized(known.table),
    column: null,
    kind: 'uuid',
    link: { kind, path },
    choices: null,
    system: false,
    computed: false,
    views: { ...everyView, list: 'hide' },
    renderers: {},
  })
  const children = inboundRelations(catalog, schema, table)
    .filter((relation) => !isJoinTable(catalog, relation.schema, relation.table))
    .map((r) =>
      rowsOf('children', {
        kind: 'rows',
        schema: r.schema,
        table: r.table,
        fk: r.column,
        target: 'id',
        target_schema: r.schema,
        target_table: r.table,
        target_column: 'id',
      })
    )
  const joins = joinsOf(catalog, schema, table)
  const links = joins.map((join) => {
    const [back, other] =
      joinSide(join, schema, table) === 'left' ? [join.left, join.right] : [join.right, join.left]
    // Two join tables may lead to the same table (a market's own places and its rivals'):
    // each is then known by its own table.
    const twin = joins.some(
      (j) => j !== join && [j.left.target_table, j.right.target_table].includes(other.target_table)
    )
    return rowsOf(
      'links',
      {
        kind: 'rows',
        schema: join.schema,
        table: join.table,
        fk: back.column,
        target: other.column,
        target_schema: other.target_schema,
        target_table: other.target_table,
        target_column: other.target_column,
        payload: join.payload,
      },
      twin ? join : undefined
    )
  })
  return [
    ...columns.filter((c) => !c.system),
    ...columns.filter((c) => c.system),
    ...children,
    ...links,
  ]
}

/** How each relation of a table reaches other rows: for the search and the filters. */
export function reachesOf(catalog: Catalog, columns: TableColumn[]): Record<string, RelationReach> {
  const label = (schema: string, table: string) =>
    tableOf(catalog, schema, table)?.can_select
      ? (labelColumn(catalog, schema, table) ?? undefined)
      : undefined
  const out: Record<string, RelationReach> = {}
  for (const one of columns) {
    const path = one.link?.path
    if (path)
      out[one.name] = {
        ...path,
        target_column: path.target_column ?? 'id',
        label: label(path.target_schema, path.target_table),
      }
    else if (one.relation)
      out[one.name] = {
        kind: 'column',
        schema: one.relation.target_schema,
        table: one.relation.target_table,
        column: one.name,
        target_column: one.relation.target_column,
        label: label(one.relation.target_schema, one.relation.target_table),
      }
  }
  return out
}

const furthers = new WeakMap<Catalog, Map<string, Record<string, RelationReach>>>()

/**
 * How the relations of any table of a catalog reach other rows: what a condition asks for
 * when it follows a relation of a table it has reached. A table is read once.
 */
export const furtherReaches = (catalog: Catalog) => (schema: string, table: string) => {
  const read = furthers.get(catalog) ?? new Map<string, Record<string, RelationReach>>()
  furthers.set(catalog, read)
  const key = JSON.stringify([schema, table])
  const known = read.get(key) ?? reachesOf(catalog, tableColumns(catalog, schema, table))
  read.set(key, known)
  return known
}

/** The operators a column offers in a filter. */
export function operatorsOf(column: TableColumn): readonly Operator[] {
  if (column.link) return relationOperators
  const said = column.column && siteType(column.column.type)?.operators
  if (said) return said
  const base: Operator[] = ['eq', 'neq', 'is_null', 'not_null']
  if (column.relation || column.kind === 'uuid' || column.kind === 'boolean') return base
  if (column.choices) return [...base, 'in', 'not_in']
  if (['integer', 'number', 'date', 'moment', 'time'].includes(column.kind))
    return [...base, 'gt', 'gte', 'lt', 'lte']
  return [...base, 'contains', 'starts_with', 'ends_with', 'matches']
}
