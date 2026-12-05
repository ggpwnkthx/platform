import { Badge, Group, Stack, Text, Timeline } from '@mantine/core'
import { ToolButton } from '../ui/controls.tsx'
import type { VersionInfo } from '@platform/core'

type Values = Record<string, unknown>
/** The columns every table keeps for its versions: who, when, which. */
const stamp = new Set(['id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'version'])
const dated = /^\d{4}-\d\d-\d\d/

/** Whether two values are one, however each was read: a number as text, a moment as text. */
function same(a: unknown, b: unknown): boolean {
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
function changedColumns(was: Values, now: Values) {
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
            <Badge size="sm">version {String(current.version)}</Badge>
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
                <ToolButton size="compact-xs" variant="subtle" onClick={() => onPutBack(v.data)}>
                  Put back version {v.version}
                </ToolButton>
              </Group>
            )}
          </Stack>
        </Timeline.Item>
      ))}
    </Timeline>
  )
}
