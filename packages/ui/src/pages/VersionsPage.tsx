import { Badge, Button, Group, Select, Stack, Text, Timeline } from '@mantine/core'
import {
  insertWithLinksStatement,
  recentVersions,
  rowsById,
  type VersionInfo,
} from '@platform/core'
import { useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { labelOf, nameOf, tablesFirst } from '../app/names.ts'
import { useRead } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { type Signed, useSession } from '../session/session.ts'
import { AnchorTo } from '../ui/links.tsx'
import { Empty, Loaded, Page } from '../ui/Page.tsx'

type Values = Record<string, unknown>
/** The columns every table keeps for its versions: who, when, which. */
const stamp = new Set(['id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'version'])
const dated = /^\d{4}-\d\d-\d\d/

/** Whether two values are one, however each was read: a number as text, a moment as text. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b || (a == null && b == null)) return true
  if (a == null || b == null) return false
  if (typeof a !== 'object' && typeof b !== 'object') {
    const [x, y] = [String(a), String(b)]
    if (x !== '' && y !== '' && !Number.isNaN(Number(x)) && !Number.isNaN(Number(y)))
      return Number(x) === Number(y)
    if (dated.test(x) && dated.test(y)) return Date.parse(x) === Date.parse(y)
  }
  if (a instanceof Date || b instanceof Date) return Date.parse(String(a)) === Date.parse(String(b))
  return JSON.stringify(a) === JSON.stringify(b)
}

/** What a write changed: each column that differs between one version and the next. */
export function changedColumns(was: Values, now: Values) {
  return [...new Set([...Object.keys(was), ...Object.keys(now)])]
    .filter((key) => !stamp.has(key) && !same(was[key], now[key]))
    .map((key) => ({ key, was: was[key], now: now[key] }))
}

const shown = (value: unknown) =>
  value == null
    ? '(empty)'
    : value instanceof Date
      ? value.toLocaleString()
      : typeof value === 'string'
        ? dated.test(value) && !Number.isNaN(Date.parse(value))
          ? new Date(value).toLocaleString()
          : value
        : JSON.stringify(value)
const when = (value: unknown) => (value ? new Date(String(value)).toLocaleString() : '')

type Naming = (column: string) => string

function Changes({ was, now, named }: { was: Values; now: Values; named: Naming }) {
  const changed = changedColumns(was, now)
  if (!changed.length) return <Text size="xs">No column you may read changed.</Text>
  return (
    <Stack gap={2}>
      {changed.map((c) => (
        <Text size="xs" key={c.key}>
          <Text span fw={500}>
            {named(c.key)}
          </Text>{' '}
          <Text span c="dimmed">
            {shown(c.was)}
          </Text>{' '}
          → {shown(c.now)}
        </Text>
      ))}
    </Stack>
  )
}

/**
 * A row's versions, newest first: the row as it is now, then each kept version, with what the
 * write that made it changed. A kept version's values can be put back into the row's form.
 */
export function RowVersions({
  current,
  kept,
  named,
  onPutBack,
}: {
  current: Values
  kept: VersionInfo[]
  named: Naming
  onPutBack?: (values: Values) => void
}) {
  return (
    <Timeline bulletSize={14} lineWidth={2} active={0}>
      <Timeline.Item
        title={
          <Group gap="xs">
            <Badge size="sm" variant="light">
              version {String(current.version)}
            </Badge>
            <Text size="sm">now</Text>
          </Group>
        }
      >
        <Text size="xs" c="dimmed">
          by {String(current.updated_by)}, since {when(current.updated_at)}
        </Text>
        {kept[0] && <Changes was={kept[0].data} now={current} named={named} />}
      </Timeline.Item>
      {kept.map((v, i) => (
        <Timeline.Item
          key={v.since}
          title={
            <Group gap="xs">
              <Badge size="sm" variant="default">
                version {v.version}
              </Badge>
              <Text size="xs" c="dimmed">
                {when(v.since)} to {when(v.until)}
              </Text>
            </Group>
          }
        >
          <Stack gap={4}>
            <Text size="xs" c="dimmed">
              by {String(v.data.updated_by ?? v.data.created_by ?? 'someone')}
            </Text>
            {kept[i + 1] ? (
              <Changes was={kept[i + 1]!.data} now={v.data} named={named} />
            ) : v.version === 1 ? (
              <Text size="xs">The row as it was made.</Text>
            ) : null}
            {onPutBack && (
              <Group>
                <Button size="compact-xs" variant="subtle" onClick={() => onPutBack(v.data)}>
                  Put back version {v.version}
                </Button>
              </Group>
            )}
          </Stack>
        </Timeline.Item>
      ))}
    </Timeline>
  )
}

/** A removed row, as its last version had it: the statement that makes it again. */
function againStatement(signed: Signed, v: VersionInfo) {
  const columns = signed.catalog.columns.filter(
    (c) => c.schema === v.schema && c.table === v.table && c.can_insert && !c.generated
  )
  const values: Values = {}
  for (const c of columns) {
    if (stamp.has(c.name) && c.name !== 'id') continue
    const value = v.data[c.name]
    if (value === undefined || value === null) continue
    values[c.name] = /^jsonb?$/.test(c.type) ? JSON.stringify(value) : value
  }
  return { ...insertWithLinksStatement(v.schema, v.table, values, []), changesARow: true }
}

/** What writes ended in a schema: every version kept, from the interface or any client. */
export function VersionsPage() {
  const { schema } = useParams({ from: '/versions/$schema' })
  const signed = useSession()
  const [table, setTable] = useState<string | null>(null)
  const entries = useRead(['versions', schema, table], async (s) => {
    const found = await recentVersions(s.db, schema, { table: table ?? undefined, limit: 200 })
    // A row's newest kept version became the row as it is now: read it, as the reader may.
    const missing = Map.groupBy(
      found.filter((v) => v.ended_how === 'UPDATE' && !v.next),
      (v) => v.table
    )
    for (const [name, versions] of missing) {
      const columns = s.catalog.columns
        .filter((c) => c.schema === schema && c.table === name && c.can_select)
        .map((c) => c.name)
      const rows = await rowsById(
        s.db,
        schema,
        name,
        columns,
        versions.map((v) => v.id)
      ).catch(() => [])
      for (const v of versions) v.next = (rows.find((r) => r.id === v.id) as Values) ?? null
    }
    return found
  })
  const kept = signed.catalog.tables.filter((t) => t.schema === schema && t.keeps_versions)
  const { main, aside } = tablesFirst(signed.catalog, schema)
  return (
    <Page
      title="Versions"
      description={`What writes changed in ${nameOf(signed.presentations, schema)}: each version a write ended, as far as you may read the row now. The owners of a table also see the rows that were removed.`}
    >
      <Select
        label="Table"
        placeholder="Every table"
        clearable
        value={table}
        onChange={setTable}
        w={280}
        data={[...main, ...aside]
          .filter((t) => kept.includes(t))
          .map((t) => ({ value: t.name, label: nameOf(signed.presentations, schema, t.name) }))}
      />
      <Loaded query={entries}>
        {(rows) =>
          rows.length ? (
            <Timeline bulletSize={14} lineWidth={2}>
              {rows.map((v) => (
                <Entry key={`${v.table}.${v.id}.${v.since}`} signed={signed} v={v} />
              ))}
            </Timeline>
          ) : (
            <Empty>No write has ended a version you may read here.</Empty>
          )
        }
      </Loaded>
    </Page>
  )
}

function Entry({ signed, v }: { signed: Signed; v: VersionInfo }) {
  const removed = v.ended_how === 'DELETE'
  const label = labelOf(signed, v.schema, v.table)
  const name = String((label && v.data[label]) ?? v.id)
  const mayMake = signed.catalog.tables.find(
    (t) => t.schema === v.schema && t.name === v.table
  )?.can_insert
  return (
    <Timeline.Item
      title={
        <Group gap="xs">
          <Badge size="sm" variant="light" color={removed ? 'red' : 'indigo'}>
            {removed ? 'removed' : 'changed'}
          </Badge>
          <Text size="sm">{nameOf(signed.presentations, v.schema, v.table)}</Text>
          {removed ? (
            <Text size="sm">{name}</Text>
          ) : (
            <AnchorTo
              size="sm"
              to="/data/$schema/$table/$id"
              params={{ schema: v.schema, table: v.table, id: v.id }}
            >
              {name}
            </AnchorTo>
          )}
          <Text size="xs" c="dimmed">
            version {v.version}, ended by {v.ended_by}, {when(v.until)}
          </Text>
        </Group>
      }
    >
      {removed ? (
        mayMake && (
          <Button
            mt={4}
            size="compact-xs"
            variant="subtle"
            onClick={() =>
              propose({ title: 'Put the row back', statements: [againStatement(signed, v)] })
            }
          >
            Put the row back
          </Button>
        )
      ) : v.next ? (
        <Changes
          was={v.data}
          now={v.next}
          named={(column) => nameOf(signed.presentations, v.schema, v.table, column)}
        />
      ) : (
        <Text size="xs">The row is no longer one you may read.</Text>
      )}
    </Timeline.Item>
  )
}
