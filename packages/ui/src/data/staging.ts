import { insertStatement, updateStatement } from '@platform/core'
import { useSyncExternalStore } from 'react'
import type { Statement } from '../change/change.ts'
import { wordsOf } from '../ui/words.ts'
import type { Row } from './table.ts'

/**
 * The changes made in a grid and not yet written: each row's new values, beside the row as
 * it was read. Nothing is written until the statements are shown and run, each UPDATE
 * guarded by the version the reader saw.
 *
 * Every table holds its own changes, so that a reader who looks at another table and comes
 * back finds theirs where they left them. A row that is to be made is held under a key of
 * its own (`new:1`, `new:2`…), and a table keeps what was done in order, so that a change
 * may be taken back and made again.
 */
export interface Staged {
  /** The row as it was read, where it is a row that was read. A row that is to be made has none. */
  row: Row | null
  /** The values changed, by column. */
  values: Row
  /** What PostgreSQL said when it refused the write of this row, where it did. */
  refused?: string
}

/** One cell changed: what it held before, and what it holds after. */
interface Edit {
  key: string
  column: string
  was: unknown
  now: unknown
}

interface Held {
  /** The rows with changes, in the order they were first changed. */
  rows: Map<string, Staged>
  /** Every row touched here, as it was read: what a change is compared with, and undone to. */
  seen: Map<string, Row | null>
  /** What was done, in order; what was taken back waits in `undone`. */
  done: Edit[]
  undone: Edit[]
  /** How many rows were added to be made. */
  made: number
}

const tables = new Map<string, Held>()
const NONE: ReadonlyMap<string, Staged> = new Map()
let changed: string[] = []
const listeners = new Set<() => void>()
const tell = () => {
  changed = [...tables].filter(([, held]) => held.rows.size > 0).map(([name]) => name)
  for (const listener of listeners) listener()
}
const peek = (schema: string, table: string): Held | undefined => tables.get(`${schema}.${table}`)
const held = (schema: string, table: string): Held => {
  const name = `${schema}.${table}`
  let there = tables.get(name)
  if (!there) {
    there = { rows: new Map(), seen: new Map(), done: [], undone: [], made: 0 }
    tables.set(name, there)
  }
  return there
}
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** A value as a change says it: what was there, and what is there now. */
export const word = (value: unknown) =>
  value === null || value === undefined ? 'empty' : wordsOf(value) || '""'

/** Writes a value into a row's changes, or takes it out where it is the row's own value again. */
function write(there: Held, key: string, row: Row | null, column: string, value: unknown) {
  const before = there.rows.get(key) ?? { row, values: {} }
  const values = { ...before.values }
  if (same(row?.[column], value)) delete values[column]
  else values[column] = value
  const rows = new Map(there.rows)
  // A row that was read and is its own again is no longer changed; a row to be made is
  // kept while it is empty, for it was asked for. A change made to a row ends its refusal.
  if (Object.keys(values).length || !row) rows.set(key, { row: before.row ?? row, values })
  else rows.delete(key)
  there.rows = rows
}

export const staging = {
  /** The changes of a table, by the key of the row they are of. */
  of: (schema: string, table: string): ReadonlyMap<string, Staged> =>
    peek(schema, table)?.rows ?? NONE,
  /** The tables that hold changes, as `schema.table`. */
  tables: (): readonly string[] => changed,
  /** Adds a row to be made, and answers with the key it is held under. */
  add(schema: string, table: string): string {
    const there = held(schema, table)
    there.made += 1
    const key = `new:${there.made}`
    there.seen.set(key, null)
    there.rows = new Map(there.rows).set(key, { row: null, values: {} })
    tell()
    return key
  },
  /**
   * Changes a cell of a row: `row` is the row as it was read, or nothing for a row to be
   * made. Answers whether the cell was changed: a cell written with what it holds is not.
   */
  set(
    schema: string,
    table: string,
    key: string,
    row: Row | null,
    column: string,
    value: unknown
  ): boolean {
    const there = held(schema, table)
    if (!there.seen.has(key)) there.seen = new Map(there.seen).set(key, row)
    const original = there.seen.get(key) ?? null
    const staged = there.rows.get(key)?.values
    const was = staged && column in staged ? staged[column] : (original?.[column] ?? null)
    const now = same(original?.[column], value) ? (original?.[column] ?? null) : value
    // A cell written with what it already holds is not a change: nothing to remember of it.
    if (same(was, now)) return false
    there.done = [...there.done, { key, column, was, now }]
    there.undone = []
    write(there, key, original, column, value)
    tell()
    return true
  },
  /** Puts a cell back to the value the row was read with. */
  revert(schema: string, table: string, key: string, column: string) {
    const there = peek(schema, table)
    const row = there?.seen.get(key)
    const values = there?.rows.get(key)?.values
    if (there && values && column in values)
      staging.set(schema, table, key, row ?? null, column, row?.[column] ?? null)
  },
  /** Takes back the last change of a table, and answers whether there was one. */
  undo(schema: string, table: string): boolean {
    const there = peek(schema, table)
    const edit = there?.done.at(-1)
    if (!there || !edit) return false
    there.done = there.done.slice(0, -1)
    there.undone = [...there.undone, edit]
    write(there, edit.key, there.seen.get(edit.key) ?? null, edit.column, edit.was)
    tell()
    return true
  },
  /** Makes again the last change taken back, and answers whether there was one. */
  redo(schema: string, table: string): boolean {
    const there = peek(schema, table)
    const edit = there?.undone.at(-1)
    if (!there || !edit) return false
    there.undone = there.undone.slice(0, -1)
    there.done = [...there.done, edit]
    write(there, edit.key, there.seen.get(edit.key) ?? null, edit.column, edit.now)
    tell()
    return true
  },
  /** The keys of the rows the statements are made for, in the order they are made in. */
  keys: (schema: string, table: string): string[] =>
    [...staging.of(schema, table)]
      .filter(([, one]) => one.row || Object.keys(one.values).length)
      .map(([key]) => key),
  /** Marks the row whose write PostgreSQL refused, with what it said. */
  refuse(schema: string, table: string, key: string, said: string) {
    const there = peek(schema, table)
    const one = there?.rows.get(key)
    if (!there || !one) return
    there.rows = new Map(there.rows).set(key, { ...one, refused: said })
    tell()
  },
  /** Forgets the changes of one row, or of the whole table. */
  forget(schema: string, table: string, key?: string) {
    const there = peek(schema, table)
    if (!there) return
    if (key === undefined) tables.delete(`${schema}.${table}`)
    else {
      there.rows = new Map(there.rows)
      there.rows.delete(key)
      there.done = there.done.filter((edit) => edit.key !== key)
      there.undone = there.undone.filter((edit) => edit.key !== key)
    }
    tell()
  },
  /**
   * The statements that write the changes of a table, in the order the rows were changed.
   * `written` says how a value of a column is written, where it is not written as it is held.
   */
  statements(
    schema: string,
    table: string,
    written: (column: string, value: unknown) => unknown = (_, value) => value
  ): Statement[] {
    const out: Statement[] = []
    for (const [key, { row, values }] of staging.of(schema, table)) {
      const held = Object.fromEntries(
        Object.entries(values).map(([column, value]) => [column, written(column, value)])
      )
      if (row)
        out.push({
          ...updateStatement(schema, table, key, held, row.version as number),
          changesARow: true,
        })
      else if (Object.keys(held).length) out.push(insertStatement(schema, table, held))
    }
    return out
  },
  /**
   * What the changes of a table do, in words: one entry for each cell changed, saying the
   * row, the column, and what was there and is there now. `name` says what a row is called,
   * `label` what a column is.
   */
  said(
    schema: string,
    table: string,
    name: (key: string, row: Row | null) => string,
    label: (column: string) => string
  ): { key: string; column: string; line: string }[] {
    return [...staging.of(schema, table)].flatMap(([key, { row, values }]) =>
      Object.entries(values).map(([column, now]) => ({
        key,
        column,
        line: `${name(key, row)} — ${label(column)}: ${word(row?.[column])} → ${word(now)}`,
      }))
    )
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}

/** The changes of a table, as they are now. */
export const useStaged = (schema: string, table: string) =>
  useSyncExternalStore(staging.subscribe, () => staging.of(schema, table))
/** The tables that hold changes, as they are now. */
export const useStagedTables = () => useSyncExternalStore(staging.subscribe, staging.tables)
