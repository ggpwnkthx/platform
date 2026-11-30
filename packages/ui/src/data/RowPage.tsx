import { Box, Button, Card, Flex, Group, Stack, Text, Title } from '@mantine/core'
import { isJoinTable, linkedRows, pointingRows, rowVersions, selectRow } from '@platform/core'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { nameOf } from '../app/names.ts'
import { useRead } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { SchemaForm } from '../form/Form.tsx'
import { RowVersions } from '../pages/VersionsPage.tsx'
import { type Signed, useSession } from '../session/session.ts'
import { AnchorTo } from '../ui/links.tsx'
import { Empty, Loaded, Page } from '../ui/Page.tsx'
import { putBack, removeStatement, rowForm, rowStatements, toForm } from './rowForm.ts'
import { readable, readTable, type Row, type Table } from './table.ts'
import { widgets } from './widgets.tsx'

async function readRow(signed: Signed, t: Table, id: string): Promise<Row | null> {
  const row = await selectRow(
    signed.db,
    t.schema,
    t.table,
    readable(t).map((c) => c.name),
    id
  )
  if (!row) return null
  const form = toForm(t, row)
  for (const c of t.columns.filter((one) => one.link?.kind === 'links'))
    form[c.name] = (
      await linkedRows(signed.db, signed.catalog, c.link!.path, id).catch(() => [])
    ).map((l) => l.id)
  return {
    ...form,
    version: row.version,
    id: row.id,
    created_at: row.created_at,
    created_by: row.created_by,
    updated_at: row.updated_at,
    updated_by: row.updated_by,
  }
}

/** One row: its form, the statement that writes it, what stands on it and what was done to it. */
export function RowPage() {
  const { schema, table, id } = useParams({ from: '/data/$schema/$table/$id' })
  const made = id === 'new'
  const data = useRead(['row', schema, table, id], async (s) => {
    const t = await readTable(s, schema, table)
    return { t, row: made ? {} : await readRow(s, t, id) }
  })
  const signed = useSession()
  return (
    <Page
      title={
        made
          ? `New row of ${nameOf(signed.presentations, schema, table)}`
          : nameOf(signed.presentations, schema, table)
      }
      description={
        <AnchorTo to="/data/$schema/$table" params={{ schema, table }} size="sm">
          Back to the rows
        </AnchorTo>
      }
    >
      <Loaded query={data}>
        {({ t, row }) =>
          row ? (
            <RowForm t={t} row={row} id={made ? null : id} />
          ) : (
            <Empty>There is no such row, or a policy keeps it from you.</Empty>
          )
        }
      </Loaded>
    </Page>
  )
}

function RowForm({ t, row, id }: { t: Table; row: Row; id: string | null }) {
  const navigate = useNavigate()
  const [value, setValue] = useState<Row>(row)
  useEffect(() => setValue(row), [row])
  const form = rowForm(t, id === null)
  const statements = rowStatements(t, row, value, id)
  const dirty = id === null || statements.length > 0
  const back = () =>
    void navigate({ to: '/data/$schema/$table', params: { schema: t.schema, table: t.table } })
  return (
    <Flex gap="xl" align="flex-start" wrap="wrap">
      <Stack gap="md" flex={2} miw={320}>
        <SchemaForm
          schema={form.schema}
          uiSchema={form.uiSchema}
          value={value}
          onChange={setValue}
          widgets={widgets}
        />
        <Group justify="space-between">
          {id !== null && t.mayDelete ? (
            <Button
              color="red"
              variant="light"
              onClick={() =>
                propose({
                  title: 'Remove this row',
                  statements: [removeStatement(t, row)],
                  done: back,
                })
              }
            >
              Remove
            </Button>
          ) : (
            <Box />
          )}
          <Button
            disabled={!dirty}
            onClick={() =>
              propose({
                title: id === null ? 'Make this row' : 'Save this row',
                statements,
                done: id === null ? back : undefined,
              })
            }
          >
            {id === null ? 'Review the INSERT' : 'Review the changes'}
          </Button>
        </Group>
      </Stack>
      {id !== null && (
        <Aside
          t={t}
          row={row}
          id={id}
          onPutBack={t.mayUpdate ? (kept) => setValue((now) => putBack(t, now, kept)) : undefined}
        />
      )}
    </Flex>
  )
}

function Aside({
  t,
  row,
  id,
  onPutBack,
}: {
  t: Table
  row: Row
  id: string
  onPutBack?: (kept: Row) => void
}) {
  // A join table's rows are the row's links, in its form: what stands on it is the rest.
  const pointing = useRead(['pointing', t.schema, t.table, id], async (s) =>
    (await pointingRows(s.db, s.catalog, t.schema, t.table, id)).filter(
      (p) => !isJoinTable(s.catalog, p.schema, p.table)
    )
  )
  const versions = useRead(['versions', t.schema, t.table, id], (s) =>
    rowVersions(s.db, t.schema, t.table, id)
  )
  // The row as it is now, column by column: its links are rows of their own, with versions.
  const current = Object.fromEntries(
    Object.entries(row).filter(
      ([key]) => !t.columns.some((c) => c.name === key && c.link?.kind === 'links')
    )
  )
  const { presentations } = useSession()
  return (
    <Stack gap="md" flex={1} miw={280}>
      <Card withBorder>
        <Stack gap={4}>
          <Text size="xs" c="dimmed">
            id
          </Text>
          <Text size="xs" ff="monospace">
            {id}
          </Text>
          <Text size="xs">
            Made by {String(row.created_by)}{' '}
            {row.created_at ? new Date(String(row.created_at)).toLocaleString() : ''}
          </Text>
          <Text size="xs">
            Changed by {String(row.updated_by)}{' '}
            {row.updated_at ? new Date(String(row.updated_at)).toLocaleString() : ''}
          </Text>
        </Stack>
      </Card>
      <Title order={2} size="h5">
        What stands on it
      </Title>
      <Loaded query={pointing}>
        {(groups) =>
          groups.length ? (
            <Stack gap="xs">
              {groups.map((g) => (
                <Stack key={`${g.table}.${g.column}`} gap={2}>
                  <Text size="sm" fw={500}>
                    {nameOf(presentations, g.schema, g.table)}{' '}
                    <Text span c="dimmed" size="xs">
                      by {g.column}
                    </Text>
                  </Text>
                  {g.rows.map((r) => (
                    <AnchorTo
                      key={r.id}
                      size="sm"
                      to="/data/$schema/$table/$id"
                      params={{ schema: g.schema, table: g.table, id: r.id }}
                    >
                      {r.label}
                    </AnchorTo>
                  ))}
                </Stack>
              ))}
            </Stack>
          ) : (
            <Empty>No row points at it.</Empty>
          )
        }
      </Loaded>
      <Title order={2} size="h5">
        Versions
      </Title>
      {t.keepsVersions ? (
        <Loaded query={versions}>
          {(kept) => (
            <RowVersions
              current={current}
              kept={kept}
              named={(column) => t.columns.find((c) => c.name === column)?.label ?? column}
              onPutBack={onPutBack}
            />
          )}
        </Loaded>
      ) : (
        <Empty>This table does not keep the versions of its rows.</Empty>
      )}
    </Stack>
  )
}
