import { namesOf, valueless, type Condition, type Filter } from '@platform/core'
import { useMemo } from 'react'
import { useRead } from '../../app/read.ts'
import { wordsOf } from '../../ui/words.ts'
import type { Field } from '../records.ts'
import { operatorWords } from '../table.ts'
import { quantifierWord } from './filter.ts'

/**
 * What a filter asks, in words: the words the controls beside it are made of, so that a
 * condition said here is the condition that was made there. A condition on the rows a
 * relation reaches says what it asks of them: "Tenants has a row whose Title is Northwind".
 * `names` says what a key is called, where the value of a condition is a key.
 */
export function conditionWords(
  cond: Condition,
  fields: readonly Field[],
  names: Record<string, string> = {}
): string {
  const field = fields.find((one) => one.name === cond.column)
  const label = field?.label ?? cond.column
  if (cond.where)
    return `${label} ${field ? quantifierWord(field, cond.op) : cond.op} ${conditionWords(
      cond.where,
      field?.reach?.fields ?? [],
      names
    )}`
  if (valueless.includes(cond.op)) return `${label} ${operatorWords[cond.op]}`
  const values = [cond.value]
    .flat()
    .filter((one) => one !== null && one !== undefined && one !== '')
  const said = values
    .map((one) => names[`${cond.column}:${String(one)}`] ?? wordsOf(one))
    .join(', ')
  return `${label} ${operatorWords[cond.op] ?? cond.op}${said ? ` ${said}` : ''}`
}

/** What a sort order is, in words: "Name, then Created at (newest first)". */
export function sortWords(sort: readonly string[], fields: readonly Field[]): string {
  const said = sort.map((one) => {
    const name = one.replace(/^-/, '')
    const field = fields.find((f) => f.name === name)
    const label = field?.label ?? name
    // A moment or a day read the other way round is newest first; anything else is descending.
    const dated = field?.input === 'date' || field?.input === 'moment'
    if (one.startsWith('-')) return `${label} (${dated ? 'newest first' : 'descending'})`
    return dated ? `${label} (oldest first)` : label
  })
  return said.length > 1 ? `${said[0]}, then ${said.slice(1).join(', then ')}` : (said[0] ?? '')
}

/** The keys a filter's conditions hold of the rows a relation reaches, by the table they are of. */
function keysOf(
  conds: readonly Condition[],
  fields: readonly Field[],
  into: Map<string, Set<string>>
) {
  for (const cond of conds) {
    const field = fields.find((one) => one.name === cond.column)
    const target = field?.reach?.target
    if (target && !cond.where)
      for (const value of [cond.value].flat())
        if (value !== null && value !== undefined && value !== '') {
          const name = `${target.schema}.${target.table}.${target.column ?? 'id'}`
          into.set(name, (into.get(name) ?? new Set()).add(String(value)))
        }
    if (cond.where) keysOf([cond.where], field?.reach?.fields ?? [], into)
  }
}

/**
 * What the keys a filter holds are called: the rows they point at are named as the names
 * beside the rows are. A filter is otherwise a list of keys, which say nothing to a reader.
 */
export function useValueNames(fields: readonly Field[], filter: Filter): Record<string, string> {
  const wanted = useMemo(() => {
    const into = new Map<string, Set<string>>()
    for (const group of filter.groups) keysOf(group.conditions, fields, into)
    return [...into].map(([name, ids]) => ({ name, ids: [...ids] }))
  }, [fields, filter])
  const read = useRead(['filter-names', wanted], async (s) => {
    const out: Record<string, string> = {}
    for (const { name, ids } of wanted) {
      const [schema, table, column] = name.split('.')
      for (const one of await namesOf(s.db, s.catalog, schema!, table!, ids, column))
        out[`${name}:${one.id}`] = one.label
    }
    return out
  })
  // Each condition's keys are named by the table they point at, and said under the column
  // that holds them: what a condition says is looked up by the column and the key.
  return useMemo(() => {
    const out: Record<string, string> = {}
    for (const group of filter.groups)
      for (const cond of group.conditions) {
        const target = fields.find((one) => one.name === cond.column)?.reach?.target
        if (!target || cond.where) continue
        const name = `${target.schema}.${target.table}.${target.column ?? 'id'}`
        for (const value of [cond.value].flat()) {
          const label = read.data?.[`${name}:${String(value)}`]
          if (label) out[`${cond.column}:${String(value)}`] = label
        }
      }
    return out
  }, [read.data, filter, fields])
}
