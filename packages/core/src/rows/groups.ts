import { sql, type SqlBool } from 'kysely'
import type { Db } from '../db.ts'
import { k } from './k.ts'
import { predicate } from './conditions.ts'
import { groupText, run, type Filter, type RelationReach } from './query.ts'

/**
 * A group of rows: the value of the grouped column, and how many rows hold it.
 */
export interface Group {
  /** The value of the grouped column, as PostgreSQL writes it. */
  readonly key: string
  /** How many rows the group holds, under the reader's own rights. */
  readonly count: number
}

/** What a group read needs: the table, the column, and the reader's own predicate. */
export interface GroupRead {
  schema: string
  table: string
  /** The column the rows are grouped by. */
  column: string
  filter?: Filter
  search?: string
  searchable?: string[]
  /** How each relation of the table is reached, for the conditions that cross one. */
  reaches?: Record<string, RelationReach>
}

/**
 * The groups of a table by one of its columns, counted by PostgreSQL under the reader's
 * own rights and the reader's own filter: a group the reader may not read is not counted
 * at all. The count is of the whole group, never of a page of it, and the key of a group
 * is the text of the column, so the condition that finds the rows of that group is the
 * same text the group is named by.
 */
export async function readGroups(db: Db, q: GroupRead): Promise<Group[]> {
  const where = predicate({
    filter: q.filter ?? { groups: [] },
    search: q.search ?? '',
    searchable: q.searchable ?? [],
    base: { schema: q.schema, table: q.table },
    reaches: q.reaches ?? {},
  })
  const key = groupText(q.column)
  const found = await run<{ key: string | null; count: number }>(
    db,
    k
      .withSchema(q.schema)
      .selectFrom(q.table)
      .select([key.as('key'), sql<number>`count(*)::int`.as('count')])
      .where(where)
      .where(sql<SqlBool>`${key} is not null`)
      .groupBy(key)
      .orderBy(key)
  )
  return found.rows
    .filter((row): row is { key: string; count: number } => row.key !== null)
    .map((row) => ({ key: row.key, count: row.count }))
}
