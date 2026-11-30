import { useNavigate, useParams } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import type { Filter } from '@platform/core'
import type { Column } from '../columns/types.ts'
import type { View } from '../data/view.ts'
import { Button } from '../kit/controls.tsx'
import { Menu } from '../kit/menu.tsx'
import { Pill } from '../kit/marks.tsx'
import { Search } from '../kit/Search.tsx'
import { keyOf, words } from './Filters.tsx'

/**
 * The list's own controls, under the header of the page: what the reader is looking for,
 * which columns are in view, what the rows are filtered by, how they are sorted, and what
 * they are grouped by. Each of them is said in the address.
 */
export function ListTools(props: {
  view: View
  /** The columns of the table, as the reader may read them. */
  columns: Column[]
  /** The filter of the address. */
  filter: Filter
  /** The search of the address. */
  search: string
  /** The column the reader asks to filter by: the filter opens on it. */
  filterBy?: string | null
  /** The filter is opened: the conditions of the rows are said. */
  onFilter(): void
  /** The conditions of the rows are changed: the address says them. */
  onChangeFilter(filter: Filter): void
  onChange(change: Partial<View>): void
}) {
  const { view } = props
  const navigate = useNavigate()
  const { resource } = useParams({ from: '/$resource' })
  // The filter and the search are the address's own, beside the arrangement.
  const say = useCallback(
    (change: Record<string, unknown>) =>
      void navigate({
        to: '/$resource',
        params: { resource },
        search: (old: Record<string, unknown>) => ({ ...old, ...change }),
        replace: true,
      }),
    [navigate, resource]
  )
  // The search is said in the address, but not on every keystroke: the rows are read again
  // when the reader stops.
  const [asked, setAsked] = useState(props.search)
  // The search is said in the address, but not on every keystroke: the rows are read again
  // when the reader stops.
  useEffect(() => {
    if (asked === props.search) return
    const wait = setTimeout(() => say({ search: asked || undefined }), 300)
    return () => clearTimeout(wait)
  }, [asked, props.search, say])
  const hidden = view.columns.filter((one) => one.hidden).length
  const sortable = props.columns.filter((one) => one.column)
  const sorted = view.sort[0]?.replace(/^-/, '') ?? ''
  return (
    <>
      <Search label="Search the rows" value={asked} onChange={setAsked} placeholder="Search" />
      <Menu
        label={`Columns ${view.columns.length - hidden}/${view.columns.length}`}
        items={view.columns.flatMap((one) => [
          {
            said: one.hidden ? `Show ${one.name}` : `Hide ${one.name}`,
            onClick: () =>
              props.onChange({
                columns: view.columns.map((column) =>
                  column.name === one.name ? { ...column, hidden: !column.hidden } : column
                ),
              }),
          },
          {
            said: one.pinned ? `Unpin ${one.name}` : `Pin ${one.name}`,
            onClick: () =>
              props.onChange({
                columns: view.columns.map((column) =>
                  column.name === one.name ? { ...column, pinned: !column.pinned } : column
                ),
              }),
          },
        ])}
      />
      {props.filter.groups.flatMap((group) =>
        group.conditions.map((condition) => (
          <Pill
            key={keyOf(condition)}
            title={`${condition.column} ${words[condition.op] ?? condition.op} ${String(condition.value ?? '')}`}
            onRemove={() => {
              const next = props.filter.groups.map((one) => ({
                ...one,
                conditions: one.conditions.filter((held) => keyOf(held) !== keyOf(condition)),
              }))
              props.onChangeFilter({ groups: next })
            }}
          >
            {condition.column} {words[condition.op] ?? condition.op} {String(condition.value ?? '')}
          </Pill>
        ))
      )}
      <Button kind="ghost" onClick={props.onFilter}>
        Filter {props.filter.groups.reduce((sum, group) => sum + group.conditions.length, 0)}
      </Button>
      <Menu
        label={`Sort ${view.sort.length}`}
        items={[
          ...sortable.map((one) => ({
            said: `${one.label} ${sorted === one.name && !view.sort[0]?.startsWith('-') ? '↓' : '↑'}`,
            onClick: () =>
              props.onChange({
                sort: [
                  sorted === one.name && view.sort[0]?.startsWith('-') ? one.name : `-${one.name}`,
                ],
              }),
          })),
          ...(view.sort.length
            ? [
                {
                  said: 'No sort',
                  onClick: () => props.onChange({ sort: [] }),
                },
              ]
            : []),
        ]}
      />
      <Menu
        label={view.groupBy ? `Grouped by ${view.groupBy}` : 'Group by'}
        items={props.columns
          .filter((one) => one.column)
          .map((one) => ({
            said: one.name,
            onClick: () => props.onChange({ groupBy: view.groupBy === one.name ? null : one.name }),
          }))}
      />
    </>
  )
}
