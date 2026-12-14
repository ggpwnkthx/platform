import { Accordion, Anchor, Badge, Group, Stack, Text } from '@mantine/core'
import { Link } from '@tanstack/react-router'
import { type ReactNode, useMemo } from 'react'
import { useRead } from '../app/read.ts'
import type { ListSearch } from '../app/router.tsx'
import { Fill } from '../ui/Frame.tsx'
import { useRowsHeld } from '../session/settings.ts'
import { ToolButton } from '../ui/controls.tsx'
import { Loaded, Loading, Refusal } from '../ui/Page.tsx'
import type { Arranged } from '../ui/arrange.ts'
import type { ColumnHead } from '../ui/RowGrid.tsx'
import { Grid } from './Grid.tsx'
import { RowCount } from './ListStatus.tsx'
import { type Asked, groupsOf, useCount, useRows } from './rows.ts'
import type { Row, Table } from './table.ts'

/** The rows of a table, in a grid that reads more as the reader comes to its end. */
export function Rows(props: {
  t: Table
  asked: Asked
  arranged: Arranged[]
  sort: string[]
  set: (patch: Partial<ListSearch>) => void
  selected: ReadonlySet<string>
  onSelect: (selected: Set<string>) => void
  onOpen: (row: Row) => void
  /** What may be done to a column, from its heading. */
  menu?: (column: ColumnHead) => ReactNode
}) {
  const held = useRowsHeld()
  const rows = useRows(props.t, props.asked, held)
  const count = useCount(props.t, props.asked)
  const pages = rows.data?.pages
  // The rows read so far, as one list: made again when a window is read, and not at every draw.
  const all = useMemo(() => (pages ?? []).flatMap((p) => p.rows as Row[]), [pages])
  const names = useMemo(
    () => Object.assign({}, ...(pages ?? []).map((p) => p.names)) as Record<string, string>,
    [pages]
  )
  if (rows.isPending) return <Loading />
  if (rows.isError) return <Refusal error={rows.error} />
  // A list with no rows says why: nothing is held to it, or nothing answers what is.
  const narrowed = !!props.asked.search || props.asked.filter.groups.length > 0
  const empty = narrowed ? (
    <Group gap="xs" justify="center">
      <Text size="sm" c="dimmed">
        No rows answer the search or the filter.
      </Text>
      <ToolButton onClick={() => props.set({ search: undefined, filter: undefined })}>
        Clear them
      </ToolButton>
    </Group>
  ) : (
    'No rows here'
  )
  // The list is full, and its last window came back full: the table has rows it does not hold.
  const cut = all.length >= held && !!pages?.at(-1)?.full
  return (
    <Stack gap={4} flex={1} mih={320}>
      <Fill label="Rows">
        <Grid
          t={props.t}
          rows={all}
          arranged={props.arranged}
          names={names}
          sort={props.sort}
          onSort={(sort) => props.set({ sort: sort.length ? sort : undefined })}
          onArrange={(columns) => props.set({ view: { columns } })}
          selected={props.selected}
          onSelect={props.onSelect}
          onOpen={props.onOpen}
          menu={props.menu}
          empty={empty}
          onEnd={() => {
            if (rows.hasNextPage && !rows.isFetchingNextPage) void rows.fetchNextPage()
          }}
          fill
        />
      </Fill>
      <RowCount read={all.length} of={count.data?.total} more={count.data?.more} />
      {cut && (
        <Text size="xs" c="dimmed" role="status">
          This list holds its first {held.toLocaleString('en-US')} rows, and the table has more.
          Narrow the filter or the search to reach the others, or export them all as a CSV. The
          number a list holds is one of{' '}
          <Anchor component={Link} to="/settings" size="xs">
            your settings
          </Anchor>
          .
        </Text>
      )}
    </Stack>
  )
}

/** The rows in groups PostgreSQL counted, under the reader's rights and filter; an open group reads its own. */
export function Grouped(props: {
  t: Table
  asked: Asked
  column: string
  open: string[]
  onOpenGroup: (keys: string[]) => void
  render: (asked: Asked) => React.ReactNode
}) {
  const groups = useRead(
    ['groups', props.t.schema, props.t.table, props.column, props.asked],
    (s) => groupsOf(s, props.t, props.column, props.asked)
  )
  return (
    <Loaded query={groups}>
      {({ groups: list, more }) => (
        <Stack gap="xs">
          <Accordion multiple value={props.open} onChange={props.onOpenGroup} variant="separated">
            {list.map((g) => (
              <Accordion.Item key={g.key} value={g.key}>
                <Accordion.Control>
                  <Group gap="xs">
                    <Text size="sm">{g.key}</Text>
                    <Badge size="xs">{g.count}</Badge>
                  </Group>
                </Accordion.Control>
                <Accordion.Panel>
                  {props.open.includes(g.key) && (
                    <Stack h={420}>
                      {props.render({
                        ...props.asked,
                        group: { column: props.column, key: g.key },
                      })}
                    </Stack>
                  )}
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
          {more && (
            <Text size="xs" c="dimmed" role="status">
              These are the first {list.length} groups, in the order of their names, and there are
              more. Narrow the filter to reach the others.
            </Text>
          )}
        </Stack>
      )}
    </Loaded>
  )
}
