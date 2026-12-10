import { Badge, Card, Group, Menu, ScrollArea, Stack, Text, UnstyledButton } from '@mantine/core'
import { updateStatement } from '@platform/core'
import type { ReactNode } from 'react'
import { useRead } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { Empty, Loaded, Loading, Refusal } from '../ui/Page.tsx'
import { wordsOf } from '../ui/words.ts'
import { drawnBy } from './renderers.ts'
import { type Asked, groupsOf, useRows } from './rows.ts'
import { readable, type Row, type Table } from './table.ts'

function RowCard({
  t,
  row,
  names,
  onOpen,
  moves,
}: {
  t: Table
  row: Row
  names: Record<string, string>
  onOpen: (row: Row) => void
  moves?: { column: string; keys: string[] }
}) {
  const shownColumns = readable(t)
    .filter((c) => !c.system && c.name !== t.label && c.views.list !== 'hide')
    .slice(0, 4)
  return (
    <Card withBorder padding="sm" w={260}>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <UnstyledButton
          onClick={() => onOpen(row)}
          aria-label={`Open ${wordsOf(row[t.label ?? 'id'])}`}
        >
          <Text fw={600} size="sm" lineClamp={2}>
            {wordsOf(row[t.label ?? 'id'])}
          </Text>
        </UnstyledButton>
        {moves && t.mayUpdate && (
          <Menu position="bottom-end">
            <Menu.Target>
              <Badge component="button" size="xs">
                Move
              </Badge>
            </Menu.Target>
            <Menu.Dropdown>
              {moves.keys
                .filter((k) => k !== wordsOf(row[moves.column]))
                .map((key) => (
                  <Menu.Item
                    key={key}
                    onClick={() =>
                      propose({
                        title: `Move to ${key}`,
                        statements: [
                          {
                            ...updateStatement(
                              t.schema,
                              t.table,
                              String(row.id),
                              { [moves.column]: key },
                              row.version as number
                            ),
                            changesARow: true,
                          },
                        ],
                      })
                    }
                  >
                    {key}
                  </Menu.Item>
                ))}
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      <Stack gap={2} mt={6}>
        {shownColumns.map((c) => {
          const v = row[c.name]
          const text =
            c.relation && v
              ? (names[`${c.name}:${v}`] ?? wordsOf(v))
              : c.kind === 'boolean'
                ? v
                  ? 'yes'
                  : 'no'
                : wordsOf(v)
          // The column's own renderer draws the value, when the site has one for it.
          const content: ReactNode = drawnBy(c, 'list', v, row, () => text)
          return content ? (
            <Text key={c.name} size="xs" lineClamp={1}>
              <Text span c="dimmed" size="xs">
                {c.label}:{' '}
              </Text>
              {content}
            </Text>
          ) : null
        })}
      </Stack>
    </Card>
  )
}

/** The rows as cards, wrapping across the page. */
export function Gallery({
  t,
  asked,
  onOpen,
}: {
  t: Table
  asked: Asked
  onOpen: (row: Row) => void
}) {
  // The cards are the first window of the rows: a card is drawn for each, and no more are read.
  const rows = useRows(t, asked, 100)
  const all = rows.data?.pages.flatMap((p) => p.rows as Row[]) ?? []
  const names = Object.assign({}, ...(rows.data?.pages.map((p) => p.names) ?? []))
  if (rows.isPending) return <Loading />
  if (rows.isError) return <Refusal error={rows.error} />
  return (
    <Group gap="sm" align="flex-start">
      {all.map((row) => (
        <RowCard key={String(row.id)} t={t} row={row} names={names} onOpen={onOpen} />
      ))}
      {!all.length && <Empty>No rows here.</Empty>}
    </Group>
  )
}

/** The rows in stacks, one for each value of a column; a card moves as a shown UPDATE. */
export function Kanban({
  t,
  asked,
  column,
  onOpen,
}: {
  t: Table
  asked: Asked
  column?: string
  onOpen: (row: Row) => void
}) {
  const groups = useRead(['groups', t.schema, t.table, column, asked], (s) =>
    column ? groupsOf(s, t, column, asked) : Promise.resolve({ groups: [], more: false })
  )
  if (!column) return <Empty>Choose a column to group by: each of its values is a stack.</Empty>
  return (
    <Loaded query={groups}>
      {({ groups: list }) => (
        <ScrollArea type="auto">
          <Group gap="md" align="flex-start" wrap="nowrap">
            {list.map((g) => (
              <Stack key={g.key} gap="xs" w={280}>
                <Group gap={6}>
                  <Text fw={600} size="sm">
                    {g.key}
                  </Text>
                  <Badge size="xs">{g.count}</Badge>
                </Group>
                <Pile
                  t={t}
                  asked={{ ...asked, group: { column, key: g.key } }}
                  onOpen={onOpen}
                  moves={{ column, keys: list.map((x) => x.key) }}
                />
              </Stack>
            ))}
          </Group>
        </ScrollArea>
      )}
    </Loaded>
  )
}
function Pile({
  t,
  asked,
  onOpen,
  moves,
}: {
  t: Table
  asked: Asked
  onOpen: (row: Row) => void
  moves: { column: string; keys: string[] }
}) {
  // The cards are the first window of the rows: a card is drawn for each, and no more are read.
  const rows = useRows(t, asked, 100)
  const names = Object.assign({}, ...(rows.data?.pages.map((p) => p.names) ?? []))
  if (rows.isPending) return <Loading />
  if (rows.isError) return <Refusal error={rows.error} />
  return (
    <Stack gap="xs">
      {(rows.data?.pages.flatMap((p) => p.rows as Row[]) ?? []).map((row) => (
        <RowCard key={String(row.id)} t={t} row={row} names={names} onOpen={onOpen} moves={moves} />
      ))}
    </Stack>
  )
}
