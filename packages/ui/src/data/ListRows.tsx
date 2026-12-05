import { Accordion, Badge, Group, Stack, Text } from '@mantine/core'
import { sqlState } from '@platform/core'
import type { SortColumn } from 'react-data-grid'
import { useRead } from '../app/read.ts'
import type { ListSearch } from '../app/router.tsx'
import { Fill } from '../ui/Frame.tsx'
import { Empty, Loaded } from '../ui/Page.tsx'
import type { Arranged } from '../ui/arrange.ts'
import { Grid } from './Grid.tsx'
import { type Asked, groupsOf, useRows } from './rows.ts'
import type { Row, Table } from './table.ts'

/** The rows of a table, in a grid that reads more as the reader comes to its end. */
export function Rows(props: {
  t: Table
  asked: Asked
  arranged: Arranged[]
  sort: SortColumn[]
  set: (patch: Partial<ListSearch>) => void
  selected: ReadonlySet<string>
  onSelect: (selected: Set<string>) => void
  onOpen: (row: Row) => void
}) {
  const rows = useRows(props.t, props.asked)
  if (rows.isPending) return <Empty>Reading…</Empty>
  if (rows.isError)
    return (
      <Empty>
        {String(sqlState(rows.error) ?? '')} {String((rows.error as Error).message)}
      </Empty>
    )
  const pages = rows.data.pages
  const all = pages.flatMap((p) => p.rows as Row[])
  const names = Object.assign({}, ...pages.map((p) => p.names)) as Record<string, string>
  return (
    <Stack gap={4} flex={1} mih={320}>
      <Fill label="Rows">
        <Grid
          t={props.t}
          rows={all}
          arranged={props.arranged}
          names={names}
          sort={props.sort}
          onSort={(s) =>
            props.set({
              sort: s.length
                ? s.map((c) => (c.direction === 'DESC' ? `-${c.columnKey}` : c.columnKey))
                : undefined,
            })
          }
          onArrange={(columns) => props.set({ view: { columns } })}
          selected={props.selected}
          onSelect={props.onSelect}
          onOpen={props.onOpen}
          onEnd={() => {
            if (rows.hasNextPage && !rows.isFetchingNextPage) void rows.fetchNextPage()
          }}
        />
      </Fill>
      <Text size="xs" c="dimmed">
        {all.length} of {pages[0]?.total ?? 0} rows read
      </Text>
    </Stack>
  )
}

/** The rows in groups PostgreSQL counted, under the reader's rights and filter; an open group reads its own. */
export function Grouped(props: {
  t: Table
  asked: Asked
  column: string
  open?: string
  onOpenGroup: (key: string | undefined) => void
  render: (asked: Asked) => React.ReactNode
}) {
  const groups = useRead(
    ['groups', props.t.schema, props.t.table, props.column, props.asked],
    (s) => groupsOf(s, props.t, props.column, props.asked)
  )
  return (
    <Loaded query={groups}>
      {(list) => (
        <Accordion
          value={props.open ?? null}
          onChange={(v) => props.onOpenGroup(v ?? undefined)}
          variant="separated"
        >
          {list.map((g) => (
            <Accordion.Item key={g.key} value={g.key}>
              <Accordion.Control>
                <Group gap="xs">
                  <Text size="sm">{g.key}</Text>
                  <Badge size="xs" variant="light">
                    {g.count}
                  </Badge>
                </Group>
              </Accordion.Control>
              <Accordion.Panel>
                {props.open === g.key && (
                  <Stack h={420}>
                    {props.render({ ...props.asked, group: { column: props.column, key: g.key } })}
                  </Stack>
                )}
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      )}
    </Loaded>
  )
}
