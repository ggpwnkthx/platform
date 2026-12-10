import { sql, type SqlBool } from 'kysely'
import type { Db } from '../db.ts'
import { type Asked, predicate } from './conditions.ts'
import { k, tableOf } from './k.ts'
import { groupText, run } from './query.ts'

/**
 * The groups of a table by one of its columns, counted by PostgreSQL under the reader's
 * own rights and the reader's own filter: a group the reader may not read is not counted
 * at all. The count is of the whole group, never of a page of it, and the key of a group
 * is the text of the column, so the condition that finds the rows of that group is the
 * same text the group is named by.
 *
 * A column of a large table may hold a value of its own in every row: the groups are read
 * as far as `upTo`, in the order of their keys, and `more` says that there are others.
 */
export async function readGroups(db: Db, q: Omit<Asked, 'group'> & { column: string }, upTo = 500) {
  const key = groupText(q.column)
  const found = await run<{ key: string; count: number }>(
    db,
    k
      .selectFrom(tableOf(q.schema, q.table))
      .select([key.as('key'), sql<number>`count(*)::int`.as('count')])
      .where(predicate(q))
      .where(sql<SqlBool>`${key} is not null`)
      .groupBy(key)
      .orderBy(key)
      .limit(upTo + 1)
  )
  return { groups: found.rows.slice(0, upTo), more: found.rows.length > upTo }
}
