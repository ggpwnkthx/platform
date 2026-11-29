import { useNavigate, useParams } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import type { Filter } from '@platform/core'
import type { Column } from '../columns/types.ts'
import type { View } from '../data/view.ts'
import { Button } from '../kit/controls.tsx'
import { Dialog } from '../kit/dialog.tsx'
import { Menu } from '../kit/menu.tsx'
import { Pill } from '../kit/marks.tsx'
import { Search } from '../kit/Search.tsx'
import { Filters, words } from './Filters.tsx'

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
  const [filtering, setFiltering] = useState(false)
  const [filterColumn, setFilterColumn] = useState<string | null>(null)
  // The reader asks to filter by a column from its own menu: the filter opens on it.
  useEffect(() => {
    if (!props.filterBy) return
    setFilterColumn(props.filterBy)
    setFiltering(true)
  }, [props.filterBy])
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
      {Object.entries(props.filter).map(([name, one]) => (
        <Pill
          key={name}
          title={`${name} ${words[one.op] ?? one.op} ${String(one.value ?? '')}`}
          onRemove={() => {
            const next = { ...props.filter }
            delete next[name]
            say({ filter: Object.keys(next).length ? next : undefined })
          }}
        >
          {name} {words[one.op] ?? one.op} {String(one.value ?? '')}
        </Pill>
      ))}
      <Button kind="ghost" onClick={() => setFiltering(true)}>
        Filter {Object.keys(props.filter).length}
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
      <Dialog title="The rows are filtered by" open={filtering} onClose={() => setFiltering(false)}>
        <Filters
          columns={props.columns.filter((one) => one.column && !one.relation)}
          filter={props.filter}
          start={filterColumn ?? undefined}
          onChange={(next) => say({ filter: next })}
          onClose={() => setFiltering(false)}
        />
      </Dialog>
    </>
  )
}
