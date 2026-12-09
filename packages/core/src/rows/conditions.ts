import { type Expression, sql, type SqlBool } from 'kysely'
import {
  asText,
  asTextOf,
  condition,
  type Condition,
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
 * The table being read, by its two names. Every name here is one name, whatever it is
 * called: a table or a column with a dot in it is not read as two, as the builder reads a
 * string it is given. The platform does not make such a name, and it reads one that is
 * there as it is.
 */
interface Base {
  schema: string
  table: string
}
/** A column of the table being read, qualified by the table's own two names. */
const ofBase = (base: Base, column: string) => sql.id(base.schema, base.table, column)
/** A column of a derived table, which is named by the alias alone. */
const ofAlias = (alias: string, column: string) => sql.id(alias, column)

/**
 * The rows a relation reaches, and how the row reaches them. The tables are derived
 * and named, so that neither of them can be mistaken for the table being read — a row
 * that points at a row of its own table is the case that needs it.
 */
const linkTable = (reach: RelationReach) => sql.id(reach.schema, reach.table).as('rel')
const one = sql.lit(1).as('one')

/**
 * A condition on a relation: what a row is linked to. It is a question about other
 * rows, so it is asked with EXISTS over the table that holds the links. A condition with
 * a `where` is asked of those rows' own columns instead of their keys.
 */
function relationCondition(
  eb: Eb,
  base: Base,
  reach: RelationReach,
  op: RelationOperator,
  values: string[],
  where?: Condition
): Expression<SqlBool> {
  if (where) return reachedCondition(eb, base, reach, op, where)
  const wanted = values.filter((value) => value !== '')
  // No rows to be linked to: nothing is linked to any of them, and nothing is linked to
  // none of them either.
  if (!wanted.length) return eb.lit(op !== 'has_any')
  // A column that points at one row: the condition is on the column itself.
  if (reach.kind === 'column') {
    const column = ofBase(base, reach.column)
    if (op === 'has_any') return eb(column, 'in', wanted)
    // A row with no link is linked to none of them: a column with nothing in it says so.
    if (op === 'has_none') return eb.or([eb(column, 'is', null), eb(column, 'not in', wanted)])
    // All of them: a column holds one row, so it is linked to all of them only if there is
    // one of them, and it points at that one.
    return wanted.length === 1 ? eb(column, '=', wanted[0]) : eb.lit(false)
  }
  const held = eb
    .selectFrom(linkTable(reach))
    .selectAll()
    .where(ofAlias('rel', reach.fk), '=', ofBase(base, 'id'))
    .where(ofAlias('rel', reach.target), 'in', wanted)
  // Every one of them: as many of the links as were asked for.
  if (op === 'has_all')
    return eb(
      held.select(eb.fn.count(ofAlias('rel', reach.target)).distinct().as('held')),
      '=',
      wanted.length
    )
  const linked = eb.exists(held.select(one))
  return op === 'has_any' ? linked : eb.not(linked)
}

/**
 * A condition on the rows a relation reaches, asked of their own columns: of the rows a
 * row reaches, the ones that answer `where`. The other table is read under an alias of its
 * own, as it is where the names it reaches are searched by, so that neither table can be
 * mistaken for the table being read.
 *
 * A row that reaches no row is held to nothing: it answers `has_none`, and `has_all` where
 * the links are rows of their own. A column points at one row, so all of it is that one
 * row answering.
 */
function reachedCondition(
  eb: Eb,
  base: Base,
  reach: RelationReach,
  op: RelationOperator,
  where: Condition
): Expression<SqlBool> {
  const key = reach.target_column ?? 'id'
  const answering = condition(eb, where, 't')
  if (reach.kind === 'column') {
    const held = eb
      .selectFrom(sql.id(reach.schema, reach.table).as('t'))
      .select(one)
      .where(ofAlias('t', key), '=', ofBase(base, reach.column))
      .where(answering)
    return op === 'has_none' ? eb.not(eb.exists(held)) : eb.exists(held)
  }
  const reached = eb
    .selectFrom(linkTable(reach))
    .select(one)
    .innerJoin(sql.id(reach.target_schema, reach.target_table).as('t'), (join) =>
      join.on(ofAlias('t', key), '=', ofAlias('rel', reach.target))
    )
    .where(ofAlias('rel', reach.fk), '=', ofBase(base, 'id'))
  // Every row it reaches answers it: none of them fails, and a condition that is unknown
  // is not an answer. The condition is held in parentheses: it may be an `is not distinct
  // from`, which the `is not true` beside it would otherwise be read as part of.
  if (op === 'has_all')
    return eb.not(eb.exists(reached.where(eb(eb.parens(answering), 'is not', true))))
  const linked = eb.exists(reached.where(answering))
  return op === 'has_none' ? eb.not(linked) : linked
}

/**
 * The names of the rows a relation reaches, searched along with the columns of the table
 * being read: a story is found by the name of its section, or of one of its tags.
 */
function labelCondition(eb: Eb, base: Base, reach: RelationReach, found: string) {
  if (!reach.label) return []
  const key = reach.target_column ?? 'id'
  const rel = eb.selectFrom(linkTable(reach)).select(one)
  // The name of the other row, as the text of that table's column: each of the two is one name.
  const named = (alias: string, column: string) => (eb2: Eb) =>
    eb2(asTextOf(alias, column), 'ilike', found)
  if (reach.kind === 'column')
    return eb.exists(
      rel
        .where(ofAlias('rel', key), '=', ofBase(base, reach.column))
        .where(named('rel', reach.label))
    )
  const other = sql.id(reach.target_schema, reach.target_table).as('t')
  return eb.exists(
    rel
      .innerJoin(other, (join) => join.on(ofAlias('t', key), '=', ofAlias('rel', reach.target)))
      .where(ofAlias('rel', reach.fk), '=', ofBase(base, 'id'))
      .where(named('t', reach.label))
  )
}

/**
 * The filters, the search of every readable column as text, and the names of the rows a
 * relation reaches. A condition on a relation is asked of the table that holds the links,
 * and needs the reach that finds them.
 */
export const predicate = (asked: Asked) => (eb: Eb) => {
  const base: Base = { schema: asked.schema, table: asked.table }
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
          ? relationCondition(eb, base, reach, one.op, [one.value].flat().map(String), one.where)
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
