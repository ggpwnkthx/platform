import type { Filter, Operator } from '@platform/core'
import type { Target } from './targets.ts'
import { wordsOf } from '../ui/words.ts'

/**
 * Rows already read — an answer to a statement, a list of the catalog — searched, filtered,
 * sorted and grouped where they are, as the rows of a table are by PostgreSQL. The words of
 * the filter are the same, so the controls are the same.
 */

/** What a column's values are written with, where they are not plain words. */
export type Input = 'number' | 'boolean' | 'date' | 'moment' | 'time'

/** A column the controls offer: its name, what it is called, and what may be asked of it. */
export interface Field {
  name: string
  label: string
  operators: readonly Operator[]
  /** What a value asked of it is written with: words, unless it says otherwise. */
  input?: Input
  /** The values the column is held to, where it is: a value asked of it is chosen among them. */
  choices?: readonly string[]
  /**
   * The rows the column reaches, where it is a relation whose rows the reader may read:
   * the table a picker offers them from, whether a row is linked to many of them or points
   * at one, and the columns of those rows that may be asked of. A relation whose rows the
   * reader may not read has none, and is asked of its keys alone.
   */
  reach?: {
    target: Target
    many: boolean
    fields: Field[]
  }
}

/** What a column holds, as far as asking about it goes. */
export type Sense = 'number' | 'boolean' | 'date' | 'text'

/** A column of rows in memory: the value it is sorted by, and the words it is searched by. */
export interface Reading<Row> {
  name: string
  value: (row: Row) => unknown
  text: (row: Row) => string
}

const base: Operator[] = ['eq', 'neq', 'is_null', 'not_null']
export const operatorsFor = (sense: Sense): readonly Operator[] =>
  sense === 'boolean'
    ? base
    : sense === 'number' || sense === 'date'
      ? [...base, 'gt', 'gte', 'lt', 'lte']
      : [...base, 'contains', 'starts_with', 'ends_with', 'matches', 'in', 'not_in']

/** What a value asked of a column of that sense is written with. */
export const inputFor = (sense: Sense): Input | undefined => (sense === 'text' ? undefined : sense)

const moment = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}(:?\d{2})?|Z)?)?$/

/** What a column's values say it holds: every one that is there of the same sense. */
export function senseOf(values: unknown[]): Sense {
  const there = values.filter((v) => v !== null && v !== undefined && v !== '')
  if (!there.length) return 'text'
  if (there.every((v) => typeof v === 'boolean')) return 'boolean'
  if (there.every((v) => typeof v === 'number' || typeof v === 'bigint')) return 'number'
  if (there.every((v) => v instanceof Date || (typeof v === 'string' && moment.test(v))))
    return 'date'
  return 'text'
}

const empty = (v: unknown) => v === null || v === undefined || v === ''
const listOf = (wanted: unknown) =>
  (Array.isArray(wanted) ? wanted : String(wanted ?? '').split(','))
    .map((x) => String(x).trim().toLowerCase())
    .filter(Boolean)

/** Compares two values as what they hold: numbers as numbers, the rest as words. */
function compare(a: unknown, b: unknown): number {
  if (empty(a) || empty(b)) return empty(a) ? (empty(b) ? 0 : 1) : -1
  const x = Number(a)
  const y = Number(b)
  if (typeof a !== 'boolean' && !Number.isNaN(x) && !Number.isNaN(y) && wordsOf(a).trim() !== '')
    return x - y
  return wordsOf(a).localeCompare(wordsOf(b), undefined, { numeric: true })
}

/** Whether a value answers a condition, the way PostgreSQL would answer it of a column. */
export function holds(op: Operator, value: unknown, wanted: unknown): boolean {
  const said = wordsOf(value).toLowerCase()
  const asked = wordsOf(wanted).toLowerCase()
  switch (op) {
    case 'is_null':
      return empty(value)
    case 'not_null':
      return !empty(value)
    case 'eq':
      return !empty(value) && (compare(value, wanted) === 0 || said === asked)
    case 'neq':
      return !empty(value) && compare(value, wanted) !== 0 && said !== asked
    case 'gt':
      return !empty(value) && compare(value, wanted) > 0
    case 'gte':
      return !empty(value) && compare(value, wanted) >= 0
    case 'lt':
      return !empty(value) && compare(value, wanted) < 0
    case 'lte':
      return !empty(value) && compare(value, wanted) <= 0
    case 'contains':
      return said.includes(asked)
    case 'starts_with':
      return said.startsWith(asked)
    case 'ends_with':
      return said.endsWith(asked)
    case 'matches':
      return asked
        .split(/\s+/)
        .filter(Boolean)
        .every((word) => said.includes(word))
    case 'in':
      return listOf(wanted).includes(said)
    case 'not_in':
      return !empty(value) && !listOf(wanted).includes(said)
    default:
      return true
  }
}

/** The rows the reader asked for: found by the search, kept by the filter, in the sort. */
export function asked<Row>(
  rows: readonly Row[],
  readings: readonly Reading<Row>[],
  ask: { search: string; filter: Filter; sort: readonly string[] }
): Row[] {
  const byName = new Map(readings.map((r) => [r.name, r]))
  const words = ask.search.trim().toLowerCase()
  const kept = rows.filter(
    (row) =>
      (!words || readings.some((r) => r.text(row).toLowerCase().includes(words))) &&
      ask.filter.groups.every((group) => {
        const answers = group.conditions
          .filter((c) => byName.has(c.column))
          .map((c) => {
            const r = byName.get(c.column)!
            // A column drawn as words is asked of its words; one drawn as itself, of its value.
            const value = r.text(row) === wordsOf(r.value(row)) ? r.value(row) : r.text(row)
            return holds(c.op, value, c.value)
          })
        return !answers.length || (group.any ? answers.some(Boolean) : answers.every(Boolean))
      })
  )
  const order = ask.sort
    .map((s) => ({ r: byName.get(s.replace(/^-/, '')), down: s.startsWith('-') }))
    .filter((o): o is { r: Reading<Row>; down: boolean } => !!o.r)
  if (!order.length) return kept
  return [...kept].sort((a, b) => {
    for (const { r, down } of order) {
      const by = compare(r.value(a), r.value(b))
      if (by) return down ? -by : by
    }
    return 0
  })
}

/** The rows in groups by a column's words, the groups in order, each with its rows. */
export function grouped<Row>(rows: readonly Row[], reading: Reading<Row>) {
  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const key = reading.text(row) || '(empty)'
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => compare(a, b))
    .map(([key, list]) => ({ key, rows: list }))
}
