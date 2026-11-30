import { operators, type Filter, type FilterGroup, type Operator } from './query.ts'

/**
 * The filter as the address may hold it: groups of conditions, each on a column of its
 * own. A value that is not a filter is no filter, and a condition of an operator the
 * platform does not know is not a condition.
 */
export const heardFilter = (value: unknown): Filter | null => {
  if (!value || typeof value !== 'object') return null
  const groups = (value as { groups?: unknown }).groups
  if (!Array.isArray(groups)) return null
  return {
    groups: groups.map((group) => {
      const one = group as Partial<FilterGroup> | undefined
      const conditions = Array.isArray(one?.conditions) ? one.conditions : []
      return {
        any: one?.any === true,
        conditions: conditions.flatMap((condition) => {
          const held = condition as { column?: unknown; op?: unknown; value?: unknown } | undefined
          if (!held || typeof held.column !== 'string') return []
          if (!operators.includes(held.op as Operator)) return []
          return [{ column: held.column, op: held.op as Operator, value: held.value }]
        }),
      }
    }),
  }
}
