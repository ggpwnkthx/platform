import { updateStatement } from '@platform/core'
import { useSyncExternalStore } from 'react'
import type { Statement } from '../change/change.ts'
import type { Row } from './table.ts'

/**
 * The changes made in the grid and not yet written: each row's new values, beside the row
 * as it was read. Nothing is written until the statements are shown and run, each one an
 * UPDATE guarded by the version the reader saw.
 */
export interface Staged {
  row: Row
  values: Row
}
let staged = new Map<string, Staged>()
let where = ''
const listeners = new Set<() => void>()
const tell = () => {
  for (const listener of listeners) listener()
}

export const staging = {
  /** The table the staged changes are of: another table forgets them. */
  of(schema: string, table: string) {
    if (where !== `${schema}.${table}`) {
      where = `${schema}.${table}`
      staged = new Map()
    }
  },
  set(row: Row, column: string, value: unknown) {
    const id = String(row.id)
    const held = staged.get(id) ?? { row, values: {} }
    const next = new Map(staged)
    const values = { ...held.values }
    if (JSON.stringify(row[column] ?? null) === JSON.stringify(value ?? null)) delete values[column]
    else values[column] = value
    if (Object.keys(values).length) next.set(id, { row, values })
    else next.delete(id)
    staged = next
    tell()
  },
  forget() {
    staged = new Map()
    tell()
  },
  statements(schema: string, table: string): Statement[] {
    return [...staged.entries()].map(([id, { row, values }]) => ({
      ...updateStatement(schema, table, id, values, row.version as number),
      changesARow: true,
    }))
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}
export const useStaged = () => useSyncExternalStore(staging.subscribe, () => staged)
