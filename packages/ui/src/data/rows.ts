import {
  type Db,
  deleteRow as writeDelete,
  insertRow as writeInsert,
  type LinkedRow,
  linkedRows,
  selectRow,
  setLinks as writeLinks,
  sqlState,
  transaction,
  updateRow as writeUpdate,
} from '@platform/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Column } from '../columns/types.ts'
import { session } from '../session/session.ts'
import { readable, useColumns } from './windows.ts'

export { readable, useColumns, useRows, type RowsQuery } from './windows.ts'

/** One row, as the reader may read it. */
export function useRow(schema: string, table: string, id: string) {
  const { db } = session.get()!
  const columns = useColumns(`${schema}.${table}`)
  return useQuery({
    queryKey: ['row', session.age(), schema, table, id],
    enabled: !!id && !!columns.data,
    queryFn: async () => {
      const found = await selectRow(db, schema, table, readable(columns.data ?? []), id)
      if (!found)
        throw new Error('No such row that you may read: it is gone, or a policy keeps it.')
      return found
    },
  })
}

/** The rows a row is linked to, as the links hold them. */
export function useLinked(schema: string, table: string, column: Column, id: string) {
  const { db, catalog } = session.get()!
  const path = column.link?.path
  return useQuery({
    queryKey: ['linked', session.age(), schema, table, column.name, id],
    queryFn: async () => (path ? await linkedRows(db, catalog, path, id) : ([] as LinkedRow[])),
    enabled: !!path,
  })
}

/** What the form holds as the columns receive it: only what the reader may write and did change. */
export function written(columns: Column[], data: Record<string, unknown>, previous?: Row) {
  const text = (value: unknown) => JSON.stringify(value ?? null)
  const same = (a: unknown, b: unknown) =>
    text(a) === text(b) || (typeof a === 'string' && a === text(b))
  const values: Record<string, unknown> = {}
  const links: { path: NonNullable<Column['link']>['path']; ids: string[] }[] = []
  for (const one of columns) {
    const held = one.type.toColumn ? one.type.toColumn(data[one.name]) : data[one.name]
    if (previous ? same(held, previous[one.name]) : held == null || same(held, [])) continue
    if (one.link?.kind === 'links')
      links.push({ path: one.link.path, ids: (held as unknown[]).map(String) })
    else if (one.column && !one.system && !one.computed) values[one.name] = held
  }
  return { values, links }
}
export type Row = Record<string, unknown>

/** Writes a row: an insert, an update under the version the reader saw, and a delete. */
export function useWrite(schema: string, table: string) {
  const client = useQueryClient()
  const { db } = session.get()!
  const done = () => client.invalidateQueries({ queryKey: ['rows'] })
  return {
    insert: useMutation({
      mutationFn: async (values: Record<string, unknown>) => {
        await db.exclusive((one: Db) => writeInsert(one, schema, table, values))
        done()
      },
    }),
    update: useMutation({
      mutationFn: async (values: Record<string, unknown>, previous: Row) => {
        await db.exclusive((one: Db) =>
          transaction(one, async () => {
            const changed = await writeUpdate(
              one,
              schema,
              table,
              previous.id as string,
              values,
              previous.version as number
            )
            if (!changed)
              throw new Error('PostgreSQL changed no row: a policy refused it, or the row is gone.')
          })
        )
        done()
      },
    }),
    remove: useMutation({
      mutationFn: async (asked: { id: string; version?: number }) => {
        await db.exclusive((one: Db) =>
          transaction(one, async () => {
            if (!(await writeDelete(one, schema, table, asked.id, asked.version)))
              throw new Error(
                `PostgreSQL deleted no row for ${asked.id}: it changed, or a policy refused it.`
              )
          })
        )
        done()
      },
    }),
  }
}

/** The links of a row, written as the reader saw them. */
export function useLinks(path: NonNullable<Column['link']>['path'], id: string) {
  const { db } = session.get()!
  return useMutation({
    mutationFn: async (ids: string[]) => {
      await db.exclusive((one: Db) => transaction(one, () => writeLinks(one, path, id, ids)))
    },
  })
}

/** Whether the database refused, and what it said. */
export const refusal = (error: unknown) => sqlState(error)
