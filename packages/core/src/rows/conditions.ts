import { type Expression, sql, type SqlBool } from 'kysely'
import {
  asText,
  asTextOf,
  condition,
  type Eb,
  type Filter,
  groupText,
  isRelationOperator,
  pattern,
  type RelationOperator,
  type RelationReach,
} from './query.ts'

/** The rows that are asked for: the table, and what narrows it. */
export interface Asked {
  schema: string
  table: string
  filter?: Filter
  search?: string
  searchable?: readonly string[]
  /** How each relation of the table is reached, for the conditions that cross one. */
  reaches?: Record<string, RelationReach>
  /** The group whose rows are read: the column, and the key of the group. */
  group?: { column: string; key: string }
}

/**
 * The rows a relation reaches, and how the row reaches them. The tables are derived
 * and named, so that neither of them can be mistaken for the table being read — a row
 * that points at a row of its own table is the case that needs it.
 */
const linkTable = (eb: Eb, reach: RelationReach) =>
  eb.selectFrom(`${reach.schema}.${reach.table}`).selectAll().as('rel')
const one = sql.lit(1).as('one')

/**
 * A condition on a relation: what a row is linked to. It is a question about other
 * rows, so it is asked with EXISTS over the table that holds the links.
 */
function relationCondition(
  eb: Eb,
  base: string,
  reach: RelationReach,
  op: RelationOperator,
  values: string[]
): Expression<SqlBool> {
  const wanted = values.filter((value) => value !== '')
  // No rows to be linked to: nothing is linked to any of them, and nothing is linked to
  // none of them either.
  if (!wanted.length) return eb.lit(op !== 'has_any')
  // A column that points at one row: the condition is on the column itself.
  if (reach.kind === 'column') {
    const column = `${base}.${reach.column}`
    if (op === 'has_any') return eb(column, 'in', wanted)
    // A row with no link is linked to none of them: a column with nothing in it says so.
    if (op === 'has_none') return eb.or([eb(column, 'is', null), eb(column, 'not in', wanted)])
    // All of them: a column holds one row, so it is linked to all of them only if there is
    // one of them, and it points at that one.
    return wanted.length === 1 ? eb(column, '=', wanted[0]) : eb.lit(false)
  }
  const held = eb
    .selectFrom(linkTable(eb, reach))
    .where(eb.ref(`rel.${reach.fk}`), '=', eb.ref(`${base}.id`))
    .where(eb.ref(`rel.${reach.target}`), 'in', wanted)
  // Every one of them: as many of the links as were asked for.
  if (op === 'has_all')
    return eb(
      held.select(eb.fn.count(`rel.${reach.target}`).distinct().as('held')),
      '=',
      wanted.length
    )
  const linked = eb.exists(held.select(one))
  return op === 'has_any' ? linked : eb.not(linked)
}

/**
 * The names of the rows a relation reaches, searched along with the columns of the table
 * being read: a story is found by the name of its section, or of one of its tags.
 */
function labelCondition(eb: Eb, base: string, reach: RelationReach, found: string) {
  if (!reach.label) return []
  const key = reach.target_column ?? 'id'
  const rel = eb.selectFrom(linkTable(eb, reach)).select(one)
  // The name of the other row, as the text of that table's column: each of the two is one name.
  const named = (table: string, column: string) => (eb2: Eb) =>
    eb2(asTextOf(table, column), 'ilike', found)
  if (reach.kind === 'column')
    return eb.exists(
      rel
        .where(eb.ref(`rel.${key}`), '=', eb.ref(`${base}.${reach.column}`))
        .where(named('rel', reach.label))
    )
  const other = eb.selectFrom(`${reach.target_schema}.${reach.target_table}`).selectAll().as('t')
  return eb.exists(
    rel
      .innerJoin(other, `t.${key}`, `rel.${reach.target}`)
      .where(eb.ref(`rel.${reach.fk}`), '=', eb.ref(`${base}.id`))
      .where(named('t', reach.label))
  )
}

/**
 * The filters, the search of every readable column as text, and the names of the rows a
 * relation reaches. A condition on a relation is asked of the table that holds the links,
 * and needs the reach that finds them.
 */
export const predicate = (asked: Asked) => (eb: Eb) => {
  const base = `${asked.schema}.${asked.table}`
  const reaches = asked.reaches ?? {}
  const found = pattern(asked.search?.trim())
  return eb.and([
    // The group is a condition of its own: the rows of that group, and no other.
    ...(asked.group ? [sql<SqlBool>`${groupText(asked.group.column)} = ${asked.group.key}`] : []),
    ...(asked.filter?.groups ?? []).flatMap((group) => {
      // A group is asked with the others, and every group is asked. A group of one
      // condition is that condition; a group that is empty asks nothing.
      const conditions = group.conditions.map((one) => {
        if (!isRelationOperator(one.op)) return condition(eb, one)
        const reach = reaches[one.column]
        return reach
          ? relationCondition(eb, base, reach, one.op, [one.value].flat().map(String))
          : eb.lit(false)
      })
      if (!conditions.length) return []
      return [group.any ? eb.or(conditions) : eb.and(conditions)]
    }),
    ...(asked.search?.trim() && asked.searchable?.length
      ? [
          eb.or([
            ...asked.searchable.map((c) => eb(asText(c), 'ilike', found)),
            ...Object.values(reaches).flatMap((reach) => labelCondition(eb, base, reach, found)),
          ]),
        ]
      : []),
  ])
}
