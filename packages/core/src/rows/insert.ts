import type { Statement } from '../rows.ts'
import { sql } from 'kysely'
import { id } from '../sql/kit.ts'
import { k } from './k.ts'

export function rowInsert(schema: string, table: string, values: object) {
  const held = Object.entries(values)
  return held.length
    ? sql`INSERT INTO ${id(schema, table)} (${sql.join(held.map(([column]) => id(column)))}) VALUES (${sql.join(held.map(([, value]) => sql.val(value)))})`
    : sql`INSERT INTO ${id(schema, table)} DEFAULT VALUES`
}

export function insertStatement(schema: string, table: string, values: object): Statement {
  const { sql, parameters } = rowInsert(schema, table, values).compile(k)
  return { sql, parameters }
}
