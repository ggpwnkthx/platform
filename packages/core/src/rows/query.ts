import { type Compilable, type Expression, type ExpressionBuilder, sql, type SqlBool } from 'kysely'
import type { Db } from '../db.ts'
import { ident } from '../sql/kit.ts'

/** The conditions a relation may carry: what a row is linked to. */
export const relationOperators = ['has_any', 'has_none', 'has_all'] as const
/** The conditions a column may carry, and after them a relation's. */
export const operators = [
  'eq',
  'neq',
  'contains',
  'starts_with',
  'ends_with',
  'matches',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'not_in',
  'is_null',
  'not_null',
  ...relationOperators,
] as const
export type Operator = (typeof operators)[number]
export type RelationOperator = (typeof relationOperators)[number]
export const valueless: readonly Operator[] = ['is_null', 'not_null']
export const isRelationOperator = (op: Operator): op is RelationOperator =>
  (relationOperators as readonly Operator[]).includes(op)
export interface Condition {
  column: string
  op: Operator
  value: unknown
  /**
   * A condition on the rows a relation reaches, asked instead of their keys: of the rows
   * of `column`, the ones whose own column answers it. It is read with a relation's own
   * conditions, which then say how many of them: `has_any` is one such row, `has_none` is
   * no such row, `has_all` is every row the row reaches answering it. The condition inside
   * may be of a relation of the other table, and carry a `where` of its own: a relation is
   * followed from one table to the next, `maxHops` of them and no further.
   */
  where?: Condition
}

/**
 * How many relations a condition may follow, one after another. Tables point at each other
 * in rings — a row at its parent, a contract at its tenants and they at their contracts —
 * so there is no last relation to stop at: the limit is what ends it.
 */
export const maxHops = 3

/**
 * A group of conditions: all of them are asked, or any one of them is. A group is asked
 * with the others, and every group is asked: the rows that are read are the rows of
 * every group. A column may carry several conditions in a group, and a group may carry
 * one condition on a column.
 */
export interface FilterGroup {
  /** Whether one of the group's conditions is enough: "any" rather than "all". */
  any: boolean
  conditions: Condition[]
}

/** The conditions of a filter: its groups. */
export type Filter = { groups: FilterGroup[] }

/**
 * How a row reaches the rows of a relation held in a table of links: a join table, or
 * the table of children. The same path reads the links, writes them, and filters by them.
 */
export interface RelationPath {
  kind: 'rows'
  /** The table the links live in. */
  schema: string
  table: string
  /** The column of that table that points back at the row. */
  fk: string
  /** The column of that table that holds the other row's id. */
  target: string
  /** The table the other row lives in. */
  target_schema: string
  target_table: string
  /**
   * The column of the other table the link's key points at: usually `id`. The link holds
   * the value of that column, and the other row is found by it.
   */
  target_column?: string
  /**
   * The columns of the link that carry something of its own, beside the two keys: what
   * the link is worth, or when it began. They are read, never written here.
   */
  payload?: readonly string[]
}

/**
 * How a row reaches the rows of a relation: through a column of its own, or through a
 * table of links. The same reach reads their names, tests their columns, and counts them.
 */
export type RelationReach = (
  | {
      kind: 'column'
      /** The table the other rows live in. */
      schema: string
      table: string
      /** The column of the row that points at them. */
      column: string
      /** The column of theirs the key points at: usually `id`. */
      target_column?: string
    }
  | RelationPath
) & {
  /** The column of theirs that is searched, when the search follows it. */
  label?: string
}

/** Runs what Kysely wrote on the caller's own connection. */
export const run = <Row = Record<string, unknown>>(db: Db, query: Compilable) => {
  const compiled = query.compile()
  return db.query<Row>(compiled.sql, [...compiled.parameters])
}

// biome-ignore lint/suspicious/noExplicitAny: the columns are the installation's
export type Eb = ExpressionBuilder<any, any>
export const asText = (column: string) => sql<string>`cast(${sql.id(column)} as text)`
/**
 * The text of a column of another table in the query — a linked table's own name, and the
 * column's. Each is one name, so a column with a dot in it is not read as two.
 */
export const asTextOf = (table: string, column: string) =>
  sql<string>`cast(${sql.id(table, column)} as text)`
/**
 * The text of a column, as PostgreSQL writes it: the reader chose the name, so the
 * platform's own kit quotes it. The key of a group and the condition that finds the rows
 * of that group are the same text, so the two always agree.
 */
export const groupText = (column: string) => sql<string>`cast(${sql.raw(ident(column))} as text)`
/** A pattern for ILIKE: `%` and `_` are what the reader typed, not wildcards. */
export const pattern = (value: unknown, before = '%', after = '%') =>
  before + String(value ?? '').replace(/([\\%_])/g, '\\$1') + after
const comparisons = { gt: '>', gte: '>=', lt: '<', lte: '<=' } as const

/**
 * A condition on a column. The column is named as the catalog names it, and the platform's own
 * kit holds it to one name: a name the reader chose is not read as two. `of` names the table
 * in the statement the column belongs to, where it is not the table being read: the other
 * table of a condition that crosses a relation, under the alias it is read by.
 */
export function condition(
  eb: Eb,
  { column, op, value }: Condition,
  of?: string
): Expression<SqlBool> {
  const name = of ? sql.id(of, column) : sql.id(column)
  const text = of ? asTextOf(of, column) : asText(column)
  switch (op) {
    case 'eq':
      return eb(name, 'is not distinct from', value)
    case 'neq':
      return eb(name, 'is distinct from', value)
    case 'contains':
      return eb(text, 'ilike', pattern(value))
    case 'starts_with':
      return eb(text, 'ilike', pattern(value, ''))
    case 'ends_with':
      return eb(text, 'ilike', pattern(value, '%', ''))
    // Full-text search: the words of the text, in any form PostgreSQL's parser reduces them to,
    // against what the reader typed as a web search would read it ("a phrase", -not, or).
    case 'matches':
      return sql<SqlBool>`to_tsvector('simple', ${text}) @@ websearch_to_tsquery('simple', ${String(value ?? '')})`
    case 'in':
    case 'not_in': {
      const values = [value].flat()
      return values.length ? eb(name, op === 'in' ? 'in' : 'not in', values) : eb.lit(true)
    }
    case 'is_null':
      return eb(name, 'is', null)
    case 'not_null':
      return eb(name, 'is not', null)
    default:
      if (!(op in comparisons)) throw new Error(`Unknown filter operator: ${String(op)}`)
      return eb(name, comparisons[op as keyof typeof comparisons], value)
  }
}
