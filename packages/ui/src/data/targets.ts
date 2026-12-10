import { findRows, namesOf, rowsById, selectRows } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useSession } from '../session/session.ts'
import { readable, searchable, type Row, type Table, useTable } from './table.ts'

/**
 * A table a picker offers its rows from: the schema, the table, and the key the picker
 * holds — the column a link points at, which is the id unless a key was made by hand.
 */
export interface Target {
  schema: string
  table: string
  column?: string
}

/** The options a picker offers, by value and label. */
export const optionsOf = (rows: { id: string; label: string }[]) =>
  rows.map((r) => ({ value: r.id, label: r.label }))

/**
 * The options a picker offers: the rows the words find, and the rows it already holds.
 * The held rows are always among them: a picker that cannot show what is chosen cannot
 * show what is to be unchosen.
 */
export function useTargets(target: Target, words: string, held: string[]) {
  const signed = useSession()
  const found = useQuery({
    queryKey: ['targets', target, words],
    queryFn: () =>
      findRows(signed.db, signed.catalog, target.schema, target.table, words, 25, target.column),
  })
  const named = useQuery({
    queryKey: ['names', target, held],
    queryFn: () =>
      namesOf(signed.db, signed.catalog, target.schema, target.table, held, target.column),
  })
  const all = new Map([...(named.data ?? []), ...(found.data ?? [])].map((r) => [r.id, r]))
  return optionsOf([...all.values()])
}

/**
 * The rows of a target a picker browses: the target's own rows, as the reader may read
 * them, with the columns the picker shows. A picker that may browse may look in every
 * column the reader may search, and may tell two rows apart that are named alike.
 *
 * The rows already held are always among them, however many rows there are: a picker that
 * cannot show what is chosen cannot show what is to be unchosen.
 */
export function useTargetRows(
  target: Target,
  asked: {
    words?: string
    limit?: number
    columns?: string[] | ((table: Table) => string[])
    held?: string[]
  } = {}
) {
  const signed = useSession()
  const t = useTable(target.schema, target.table)
  const words = asked.words ?? ''
  const limit = asked.limit ?? 50
  const held = asked.held ?? []
  const key = target.column ?? 'id'
  const columns = useMemo(() => {
    if (!t.data) return []
    const may = new Set(readable(t.data).map((c) => c.name))
    const beside =
      typeof asked.columns === 'function' ? asked.columns(t.data) : (asked.columns ?? [])
    const wanted = [key, t.data.label ?? key, ...beside].filter(
      (name): name is string => !!name && may.has(name)
    )
    return [...new Set(wanted)]
  }, [t.data, asked.columns, key])
  const browsed = useQuery({
    queryKey: ['target-rows', target.schema, target.table, columns, words, limit],
    queryFn: () =>
      selectRows(signed.db, {
        schema: target.schema,
        table: target.table,
        columns,
        searchable: t.data ? searchable(t.data) : [],
        reaches: t.data?.reaches ?? {},
        search: words,
        // The rows are offered in the order they are named: a picker that browses reads
        // its rows as a list of names.
        sort: t.data?.label ? [t.data.label] : [],
        limit,
        // A picker offers names: the table behind it is not counted for each word typed.
        count: false,
      }),
    enabled: !!t.data && columns.length > 0,
  })
  const kept = useQuery({
    queryKey: ['target-held', target.schema, target.table, columns, held],
    queryFn: () => rowsById(signed.db, target.schema, target.table, columns, held),
    enabled: columns.length > 0 && held.length > 0,
  })
  const rows = useMemo(() => {
    const all = new Map<string, Row>()
    for (const row of kept.data ?? []) all.set(String(row[key]), row)
    for (const row of browsed.data?.rows ?? []) all.set(String(row[key]), row)
    return [...all.values()]
  }, [kept.data, browsed.data, key])
  return {
    rows,
    pending: browsed.isPending,
    /** The target as the interface sees it: its columns, its label, and what it reaches. */
    table: t.data as Table | undefined,
  }
}
