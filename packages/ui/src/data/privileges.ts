import { type PolicyInfo, type ReachInfo, policies, reach } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { session } from '../session/session.ts'

/**
 * What one role may do with every table of every schema: PostgreSQL's own answer, so a
 * right held through a group or through PUBLIC counts, and the page is not a permission
 * evaluator of its own.
 */
export interface RoleReach {
  schema: string
  table: string
  usage: boolean
  select: ReachInfo['select']
  insert: ReachInfo['insert']
  update: ReachInfo['update']
  references: ReachInfo['references']
  delete: boolean
  truncate: boolean
  trigger: boolean
  /** The row policies that name the role, or the public. */
  policies: string[]
}

export function useRoleReach(role: string) {
  const { db, catalog } = session.get()!
  const schemas = catalog.schemas.filter((one) => one.kind === 'user').map((one) => one.name)
  return useQuery({
    queryKey: ['role-reach', session.age(), role, schemas],
    enabled: !!role,
    queryFn: async () => {
      const held: RoleReach[] = []
      for (const schema of schemas) {
        const [rows, rules] = await Promise.all([reach(db, schema, { role }), policies(db, schema)])
        for (const row of rows) {
          if (row.role !== role) continue
          held.push({
            schema,
            table: row.table,
            usage: row.usage,
            select: row.select,
            insert: row.insert,
            update: row.update,
            references: row.references,
            delete: row.delete,
            truncate: row.truncate,
            trigger: row.trigger,
            policies: named(rules, row.table, role),
          })
        }
      }
      return held
    },
  })
}

/** The policies of a table that name the role, or the public: the ones that bind it. */
const named = (rules: PolicyInfo[], table: string, role: string) =>
  rules
    .filter((rule) => rule.table === table)
    .filter((rule) => rule.roles.includes('public') || rule.roles.includes(role))
    .map((rule) => rule.name)
