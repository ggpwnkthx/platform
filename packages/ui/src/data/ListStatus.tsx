import { CloseButton, Group, Paper, ScrollArea, Stack, Text } from '@mantine/core'
import { describe, rowsById } from '@platform/core'
import { told } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { DangerButton, ToolButton } from '../ui/controls.tsx'
import { wordsOf } from '../ui/words.ts'
import { removeStatement } from './rowForm.ts'
import { staging, useStaged } from './staging.ts'
import type { Table } from './table.ts'
import { written } from './written.ts'

const n = (count: number) => count.toLocaleString('en-US')

/**
 * How many rows are in view, of how many there are: what a list of a table has read so far,
 * and what a list of rows already read shows. Every list says it the same way. A table is
 * counted so far and no further, so `more` says there are more than `of`; a list that is not
 * counted yet, or could not be in the time a statement is given, says what it has read.
 */
export const RowCount = ({ read, of, more }: { read: number; of?: number; more?: boolean }) => (
  <Text size="xs" c="dimmed">
    {of === undefined
      ? `${n(read)} ${read === 1 ? 'row' : 'rows'} read`
      : more
        ? `${n(read)} of more than ${n(Math.max(of, read))} rows`
        : read >= of
          ? `${n(read)} ${read === 1 ? 'row' : 'rows'}`
          : `${n(read)} of ${n(of)} rows`}
  </Text>
)

/**
 * The rows changed in the grid and not yet written. Each change is said in words — the row,
 * the column, what was there and what is there — and may be put back on its own; what is
 * left is written as shown statements, in one transaction.
 */
export function Staged({ t }: { t: Table }) {
  // Drawn again whenever the changes are: what is said of them is read as they are now.
  const staged = useStaged(t.schema, t.table)
  const label = (column: string) => t.columns.find((c) => c.name === column)?.label ?? column
  const name = (key: string, row: Record<string, unknown> | null) =>
    row ? (t.label ? wordsOf(row[t.label]) : '') || key : 'New row'
  const said = staging.said(t.schema, t.table, name, label)
  const rows = new Set(said.map((one) => one.key)).size
  if (!said.length) return null
  // What PostgreSQL refused, by the row it refused: said beside that row's changes.
  const refusals = [...new Set(said.map((one) => one.key))].flatMap((key) => {
    const refused = staged.get(key)?.refused
    return refused ? [{ key, refused }] : []
  })
  const statements = staging.statements(t.schema, t.table, (column, value) =>
    written(
      t.columns.find((c) => c.name === column),
      value
    )
  )
  return (
    <Paper withBorder p="xs" bg="var(--platform-staged)" role="status">
      <Stack gap="xs">
        <Group justify="space-between">
          <Text size="sm">
            {rows === 1 ? 'One row is changed' : `${rows} rows are changed`} and not yet written.
          </Text>
          <Group gap="xs">
            <ToolButton onClick={() => staging.forget(t.schema, t.table)}>
              Discard the changes
            </ToolButton>
            <ToolButton
              variant="filled"
              onClick={() =>
                propose({
                  title: 'Write the changed rows',
                  statements,
                  said: said.map((one) => one.line),
                  refused: (at, error) => {
                    const key = at === undefined ? undefined : staging.keys(t.schema, t.table)[at]
                    if (key) staging.refuse(t.schema, t.table, key, describe(error).title)
                  },
                  done: () => staging.forget(t.schema, t.table),
                })
              }
            >
              Save changes…
            </ToolButton>
          </Group>
        </Group>
        <ScrollArea.Autosize mah={132}>
          <Stack gap={2}>
            {said.map((one) => (
              <Group
                key={`${one.key}:${one.column}`}
                justify="space-between"
                wrap="nowrap"
                gap="xs"
              >
                <Text size="xs">{one.line}</Text>
                <CloseButton
                  aria-label={`Put ${label(one.column)} back`}
                  onClick={() => staging.revert(t.schema, t.table, one.key, one.column)}
                />
              </Group>
            ))}
            {refusals.map((one) => (
              <Text key={one.key} size="xs" c="red" role="alert">
                {name(one.key, staged.get(one.key)?.row ?? null)}: {one.refused}
              </Text>
            ))}
          </Stack>
        </ScrollArea.Autosize>
      </Stack>
    </Paper>
  )
}

/** The rows chosen in the list: they are forgotten, or removed as shown statements. */
export function Chosen({ t, ids, done }: { t: Table; ids: string[]; done: () => void }) {
  const signed = useSession()
  const name = (key: string, row: Record<string, unknown> | null) =>
    row ? (t.label ? wordsOf(row[t.label]) : '') || key : 'New row'
  return (
    <Paper withBorder p="xs" role="status">
      <Group justify="space-between">
        <Text size="sm">{ids.length} chosen</Text>
        <Group gap="xs">
          <ToolButton onClick={done}>Forget the choice</ToolButton>
          {t.mayDelete && (
            <DangerButton
              size="xs"
              onClick={async () => {
                // The rows are removed under the versions read with them: read them again, as they are now.
                const rows = await rowsById(
                  signed.db,
                  t.schema,
                  t.table,
                  ['id', 'version'],
                  ids
                ).catch((error) => {
                  told(error)
                  return []
                })
                propose({
                  title: `Remove ${rows.length} rows`,
                  statements: rows.map((row) => removeStatement(t, row)),
                  said: rows.map((row) => `Remove ${name(String(row.id), row)}`),
                  verb: `Remove ${rows.length === 1 ? 'the row' : 'the rows'}`,
                  done,
                })
              }}
            >
              Remove them
            </DangerButton>
          )}
        </Group>
      </Group>
    </Paper>
  )
}
