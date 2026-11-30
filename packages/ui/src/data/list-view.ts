import { useMemo } from 'react'
import { heardFilter } from '@platform/core'
import type { Column } from '../columns/types.ts'
import { heard, initialView } from './view.ts'

/**
 * What the address says the list is: the arrangement the reader made, the filter and the
 * search beside it, the sort, the page that is shown, the kind of view, and the group that
 * is open. It is all in the address, and nowhere else.
 */
export function useListView(search: Record<string, unknown>, columns: Column[]) {
  const view = useMemo(
    () =>
      heard(search.view) ??
      initialView(
        columns.flatMap((column) =>
          column.column
            ? [column.column]
            : column.link?.kind === 'links'
              ? [{ name: column.name, type: 'uuid' }]
              : []
        )
      ),
    [search.view, columns]
  )
  // The filter is the address's own, or the layout's: groups of conditions, each on a
  // column of its own.
  const filter = heardFilter(search.filter) ?? view.filter
  const asked = (search.search as string) ?? ''
  const sort = search.sort ? [String(search.sort)] : view.sort
  const page = (search.page as number) ?? 1
  const kind = (search.kind as string) ?? 'grid'
  const groupBy = view.groupBy ?? null
  const open = (search.group as { key: string; page?: number } | undefined) ?? null
  return { view, filter, asked, sort, page, kind, groupBy, open }
}
