import {
  type Condition,
  isRelationOperator,
  type Operator,
  type RelationOperator,
  relationOperators,
} from '@platform/core'
import type { Field } from '../records.ts'

/**
 * What a condition may ask: a column of the table, or a column of the rows that column
 * reaches. A relation is asked of its keys — the rows the reader picks — or of the columns
 * of those rows, which is how a filter says what it means in words rather than in keys.
 */
export interface Choice {
  field: Field
  /** The column of the rows the field reaches, where the condition asks of one. */
  inner?: Field
}

/** Every column a filter may ask of: each column, and then the columns of the rows it reaches. */
export const choices = (fields: readonly Field[]): Choice[] =>
  fields.flatMap((field) => [
    { field },
    ...(field.reach?.fields ?? []).map((inner) => ({ field, inner })),
  ])

/**
 * What a condition asks, among the choices offered: the one it names, or the column itself
 * where it names a column of the rows it reaches that is not offered — a column that was
 * taken away, or one the reader may not read. What is not offered is left as it is until
 * the condition is changed.
 */
export const chosen = (offered: readonly Choice[], cond: Condition): Choice | undefined =>
  offered.find((one) => one.field.name === cond.column && one.inner?.name === cond.where?.column) ??
  offered.find((one) => one.field.name === cond.column && !one.inner)

/** A new condition of a choice: the first of what may be asked of it, and no value yet. */
export const begin = (choice: Choice): Condition =>
  choice.inner
    ? {
        column: choice.field.name,
        op: 'has_any',
        value: null,
        where: { column: choice.inner.name, op: choice.inner.operators[0]!, value: '' },
      }
    : { column: choice.field.name, op: choice.field.operators[0]!, value: '' }

/**
 * How many of the rows a relation reaches a condition of their own asks for. A column
 * points at one row, so it is that row or none: all of one row is that row.
 */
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

/** Whether a condition's value is a list of them: what is typed is split at the commas. */
export const listed = (op: Operator): boolean =>
  isRelationOperator(op) || op === 'in' || op === 'not_in'

/** What is typed in a value box, as the condition holds it. */
export const typed = (op: Operator, raw: string): unknown =>
  listed(op) ? raw.split(',').map((one) => one.trim()) : raw

/** What a condition holds, as the words of a value box. */
export const written = (value: unknown): string =>
  Array.isArray(value) ? value.join(', ') : String(value ?? '')
