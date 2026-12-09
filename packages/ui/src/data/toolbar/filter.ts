import {
  type Condition,
  type Filter,
  isRelationOperator,
  maxHops,
  type Operator,
  type RelationOperator,
  relationOperators,
  valueless,
} from '@platform/core'
import type { Field } from '../records.ts'

/**
 * What a filter's controls say, apart from how they are drawn: what may be asked of a
 * column, what a new condition holds, and which conditions are asked at all.
 *
 * A condition is made in steps — the column, what is asked of it, the value — and until it
 * holds a value it asks nothing: the rows are not narrowed by a condition half made.
 */

/** How many of the rows a relation reaches answer a condition of their own. */
export const quantifiers = (field: Field): readonly RelationOperator[] =>
  field.reach?.many ? relationOperators : ['has_any', 'has_none']

const linked: Record<RelationOperator, string> = {
  has_any: 'has a row whose',
  has_none: 'has no row whose',
  has_all: 'has only rows whose',
}
const pointed: Record<RelationOperator, string> = {
  has_any: 'points at a row whose',
  has_none: 'points at no row whose',
  has_all: 'points at a row whose',
}
/** What a condition of the rows a relation reaches says of how many of them answer it. */
export const quantifierWord = (field: Field, op: Operator): string =>
  ((field.reach?.many ? linked : pointed) as Record<string, string>)[op] ?? op

/**
 * A way a column may be asked: an operator of its own, or — of a relation whose rows the
 * reader may read — a condition on a column of those rows, with how many of them answer.
 */
export interface Way {
  /** What the way is told apart by, among the ways of one column. */
  value: string
  op: Operator
  /** Whether it asks of the columns of the rows the relation reaches, not of their keys. */
  reached: boolean
}

/**
 * Every way a column may be asked: its own operators, and then, for a relation, the
 * conditions on the rows it reaches. A relation with no column to ask of is asked of its
 * keys alone, and so is one that may be followed no further (`further` is false): the
 * rows it reaches may reach others, and they others, round and back again, so a condition
 * follows `maxHops` of them and the last is asked of its own rows.
 */
export const ways = (field: Field, further = true): Way[] => [
  ...field.operators.map((op) => ({ value: op, op, reached: false })),
  ...(further && field.reach?.fields.length ? quantifiers(field) : []).map((op) => ({
    value: `whose:${op}`,
    op,
    reached: true,
  })),
]

/** Whether a condition that has followed that many relations may follow one more. */
export const mayFollow = (followed: number): boolean => followed < maxHops

/** The way a condition asks, as `ways` tells them apart. */
export const wayOf = (cond: Condition): string => (cond.where ? `whose:${cond.op}` : cond.op)

/** Whether a condition's value is a list of them. */
export const listed = (op: Operator): boolean =>
  isRelationOperator(op) || op === 'in' || op === 'not_in'

const blank = (op: Operator): unknown => (listed(op) ? [] : '')

/** A new condition of a column: the first of what may be asked of it, and no value yet. */
export const begin = (field: Field): Condition => {
  const op = field.operators[0]!
  return { column: field.name, op, value: blank(op) }
}

/** A new condition of a column of the rows a relation reaches. */
const beginReached = (field: Field, op: Operator, inner: Field): Condition => ({
  column: field.name,
  op,
  value: null,
  where: begin(inner),
})

/**
 * A condition asked another way. Its value is kept where the new way reads it as the old
 * one did — one value or a list of them — and a condition on the rows a relation reaches
 * keeps what it asks of them when only how many of them changes.
 */
export const turned = (field: Field, cond: Condition, way: Way): Condition => {
  if (way.reached) {
    if (cond.where) return { ...cond, op: way.op }
    return beginReached(field, way.op, field.reach!.fields[0]!)
  }
  const kept = !cond.where && listed(cond.op) === listed(way.op) && !valueless.includes(way.op)
  return { column: field.name, op: way.op, value: kept ? cond.value : blank(way.op) }
}

/** A condition of the rows a relation reaches, asking something else of them. */
export const asking = (cond: Condition, where: Condition): Condition => ({
  ...cond,
  value: null,
  where,
})

/** What a condition's value is written with. */
export type Editor =
  | 'rows'
  | 'choice'
  | 'choices'
  | 'list'
  | 'number'
  | 'boolean'
  | 'date'
  | 'moment'
  | 'time'
  | 'text'

const words: readonly Operator[] = ['contains', 'starts_with', 'ends_with', 'matches']

/**
 * What the value of a condition is written with: a picker of the rows a relation reaches,
 * the choices a column is held to, a list of values, or the input of what the column
 * holds. A part of a value is words whatever the column holds, and a condition that takes
 * no value has no input.
 */
export const editorOf = (field: Field | undefined, op: Operator): Editor | null => {
  if (valueless.includes(op)) return null
  if (field?.reach && (isRelationOperator(op) || op === 'eq' || op === 'neq')) return 'rows'
  if (words.includes(op)) return 'text'
  if (field?.choices?.length) return listed(op) ? 'choices' : 'choice'
  if (listed(op)) return 'list'
  return field?.input ?? 'text'
}

const empty = (value: unknown) => value === null || value === undefined || value === ''

/** Whether a condition is made: it holds a value, or asks without one. */
export const made = (cond: Condition): boolean => {
  if (cond.where) return made(cond.where)
  if (valueless.includes(cond.op)) return true
  if (listed(cond.op)) return [cond.value].flat().some((one) => !empty(one))
  return !empty(cond.value)
}

/**
 * The filter that is asked: the conditions that are made, and the groups that hold one.
 * What is still being made stays in the panel, and is not in the address.
 */
export const askedOf = (filter: Filter): Filter => ({
  groups: filter.groups
    .map((group) => ({ ...group, conditions: group.conditions.filter(made) }))
    .filter((group) => group.conditions.length),
})

/** A filter as one word, whatever order its parts were written in: two that ask the same are the same. */
export const keyOf = (filter: Filter): string =>
  JSON.stringify(filter, (_, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value
  )
