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
  maxHops,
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
  /**
   * How each relation of another table is reached: asked of the tables a condition has
   * reached, where it follows a relation of theirs in turn. Without it one relation is
   * followed, and a condition that asks for a second answers nothing.
   */
  further?: (schema: string, table: string) => Record<string, RelationReach>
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
  /** The name it is read under in the statement, where it is not the table being read. */
  alias?: string
}
/** A column of a table in the statement: by its alias, or by the table's own two names. */
const ofBase = (base: Base, column: string) =>
  base.alias ? sql.id(base.alias, column) : sql.id(base.schema, base.table, column)
/** A column of a derived table, which is named by the alias alone. */
const ofAlias = (alias: string, column: string) => sql.id(alias, column)

/**
 * The relations a condition follows, one after another: which one this is, and how the
 * relations of the tables it reaches are found.
 *
 * Each is read under names of its own — `rel` and `t` for the first, `rel2` and `t2` for
 * the second — so that no table of the statement can be mistaken for another. A table that
 * is reached twice, as a row's parent is a row of its own table, is two tables there.
 */
interface Hop {
  n: number
  further?: Asked['further']
}
const numbered = (name: string, hop: Hop) => (hop.n === 1 ? name : `${name}${hop.n}`)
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
  cond: Condition,
  hop: Hop
): Expression<SqlBool> {
  const op = cond.op as RelationOperator
  if (cond.where) {
    // The limit holds whoever wrote the condition: an address may be written by hand.
    if (hop.n > maxHops) throw new Error(`A filter follows ${maxHops} relations and no further`)
    return reachedCondition(eb, base, reach, op, cond.where, hop)
  }
  const wanted = [cond.value]
    .flat()
    .map(String)
    .filter((value) => value !== '')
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
  const rel = numbered('rel', hop)
  const held = eb
    .selectFrom(sql.id(reach.schema, reach.table).as(rel))
    .selectAll()
    .where(ofAlias(rel, reach.fk), '=', ofBase(base, 'id'))
    .where(ofAlias(rel, reach.target), 'in', wanted)
  // Every one of them: as many of the links as were asked for.
  if (op === 'has_all')
    return eb(
      held.select(eb.fn.count(ofAlias(rel, reach.target)).distinct().as('held')),
      '=',
      wanted.length
    )
  const linked = eb.exists(held.select(one))
  return op === 'has_any' ? linked : eb.not(linked)
}

/**
 * A condition on a table a relation has reached: a column of that table, or a relation of
 * it, which is followed in turn. A relation that table does not have answers nothing.
 */
function furtherCondition(eb: Eb, base: Base, cond: Condition, hop: Hop): Expression<SqlBool> {
  if (!isRelationOperator(cond.op)) return condition(eb, cond, base.alias)
  const reach = hop.further?.(base.schema, base.table)[cond.column]
  return reach ? relationCondition(eb, base, reach, cond, { ...hop, n: hop.n + 1 }) : eb.lit(false)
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
  where: Condition,
  hop: Hop
): Expression<SqlBool> {
  const key = reach.target_column ?? 'id'
  const t = numbered('t', hop)
  const other: Base =
    reach.kind === 'column'
      ? { schema: reach.schema, table: reach.table, alias: t }
      : { schema: reach.target_schema, table: reach.target_table, alias: t }
  const answering = furtherCondition(eb, other, where, hop)
  if (reach.kind === 'column') {
    const held = eb
      .selectFrom(sql.id(reach.schema, reach.table).as(t))
      .select(one)
      .where(ofAlias(t, key), '=', ofBase(base, reach.column))
      .where(answering)
    return op === 'has_none' ? eb.not(eb.exists(held)) : eb.exists(held)
  }
  const rel = numbered('rel', hop)
  const reached = eb
    .selectFrom(sql.id(reach.schema, reach.table).as(rel))
    .select(one)
    .innerJoin(sql.id(reach.target_schema, reach.target_table).as(t), (join) =>
      join.on(ofAlias(t, key), '=', ofAlias(rel, reach.target))
    )
    .where(ofAlias(rel, reach.fk), '=', ofBase(base, 'id'))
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
  const rel = eb.selectFrom(sql.id(reach.schema, reach.table).as('rel')).select(one)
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
          ? relationCondition(eb, base, reach, one, { n: 1, further: asked.further })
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
