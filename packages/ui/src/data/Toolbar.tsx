import {
  ActionIcon,
  Button,
  Checkbox,
  CloseButton,
  FileButton,
  Group,
  Menu,
  Popover,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core'
import {
  ident,
  operatorsOf,
  type Filter,
  layoutRemoveStatement,
  type LayoutRow,
  layoutStatement,
  valueless,
} from '@platform/core'
import { useDebouncedCallback } from '@mantine/hooks'
import { Columns3, Filter as FilterIcon, Layers, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { propose } from '../change/change.ts'
import type { ListSearch } from '../app/router.tsx'
import { AskName } from '../ui/AskName.tsx'
import type { Arranged } from './Grid.tsx'
import { operatorWords, type Table } from './table.ts'

/** The list's own controls. Each says its part of the arrangement in the address. */
export function SearchBox({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [text, setText] = useState(value)
  const later = useDebouncedCallback(onChange, 350)
  return (
    <TextInput
      aria-label="Search"
      placeholder="Search…"
      size="xs"
      w={220}
      value={text}
      onChange={(e) => {
        setText(e.currentTarget.value)
        later(e.currentTarget.value)
      }}
    />
  )
}

export function FilterButton({
  t,
  filter,
  onChange,
}: {
  t: Table
  filter: Filter
  onChange: (filter: Filter) => void
}) {
  const columns = t.columns.filter(
    (c) => (c.column?.can_select || c.link) && c.views.filter !== 'hide'
  )
  const count = filter.groups.reduce((n, g) => n + g.conditions.length, 0)
  const setGroup = (at: number, group: Filter['groups'][number] | null) =>
    onChange({
      groups: filter.groups.flatMap((g, i) =>
        i === at ? (group?.conditions.length ? [group] : []) : [g]
      ),
    })
  return (
    <Popover position="bottom-start" width={560} trapFocus>
      <Popover.Target>
        <Button
          size="xs"
          variant={count ? 'light' : 'default'}
          leftSection={<FilterIcon size={14} />}
        >
          Filter{count ? ` (${count})` : ''}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          {filter.groups.map((group, at) => (
            <Stack key={`group-${at}`} gap={6} p="xs" bg="gray.0">
              <Group justify="space-between">
                <Switch
                  size="xs"
                  label="Any one condition is enough"
                  checked={group.any}
                  onChange={(e) => setGroup(at, { ...group, any: e.currentTarget.checked })}
                />
                <CloseButton
                  size="sm"
                  aria-label="Remove the group"
                  onClick={() => setGroup(at, null)}
                />
              </Group>
              {group.conditions.map((cond, n) => {
                const column = t.columns.find((c) => c.name === cond.column)
                const choices = column ? operatorsOf(column) : []
                const set = (next: Partial<typeof cond> | null) =>
                  setGroup(at, {
                    ...group,
                    conditions: group.conditions.flatMap((c, i) =>
                      i === n ? (next ? [{ ...c, ...next }] : []) : [c]
                    ),
                  })
                return (
                  <Group key={`${cond.column}-${n}`} gap={6} wrap="nowrap">
                    <Select
                      size="xs"
                      aria-label="Column"
                      w={170}
                      data={columns.map((c) => ({ value: c.name, label: c.label }))}
                      value={cond.column}
                      onChange={(v) =>
                        v &&
                        set({
                          column: v,
                          op: operatorsOf(t.columns.find((c) => c.name === v)!)[0]!,
                          value: '',
                        })
                      }
                    />
                    <Select
                      size="xs"
                      aria-label="Condition"
                      w={140}
                      data={choices.map((o) => ({
                        value: o,
                        label: operatorWords[o] ?? o,
                      }))}
                      value={cond.op}
                      onChange={(v) => {
                        const op = choices.find((choice) => choice === v)
                        if (op) set({ op })
                      }}
                    />
                    {!valueless.includes(cond.op) && (
                      <TextInput
                        size="xs"
                        aria-label="Value"
                        flex={1}
                        value={String(cond.value ?? '')}
                        placeholder={
                          cond.op.startsWith('has_') || cond.op.endsWith('in')
                            ? 'ids or values, comma between'
                            : ''
                        }
                        onChange={(e) => {
                          const raw = e.currentTarget.value
                          set({
                            value:
                              cond.op.startsWith('has_') || cond.op.endsWith('in')
                                ? raw.split(',').map((x) => x.trim())
                                : raw,
                          })
                        }}
                      />
                    )}
                    <CloseButton
                      size="sm"
                      aria-label="Remove the condition"
                      onClick={() => set(null)}
                    />
                  </Group>
                )
              })}
              <Button
                size="xs"
                variant="subtle"
                leftSection={<Plus size={12} />}
                w="fit-content"
                onClick={() =>
                  setGroup(at, {
                    ...group,
                    conditions: [
                      ...group.conditions,
                      {
                        column: columns[0]!.name,
                        op: operatorsOf(columns[0]!)[0]!,
                        value: '',
                      },
                    ],
                  })
                }
              >
                Condition
              </Button>
            </Stack>
          ))}
          <Group justify="space-between">
            <Button
              size="xs"
              variant="default"
              leftSection={<Plus size={12} />}
              onClick={() =>
                onChange({
                  groups: [
                    ...filter.groups,
                    {
                      any: false,
                      conditions: [
                        {
                          column: columns[0]!.name,
                          op: operatorsOf(columns[0]!)[0]!,
                          value: '',
                        },
                      ],
                    },
                  ],
                })
              }
            >
              Group of conditions
            </Button>
            {count > 0 && (
              <Button size="xs" variant="subtle" onClick={() => onChange({ groups: [] })}>
                Clear
              </Button>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            Every group is asked; within one, all its conditions are, or any one of them.
          </Text>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

export function ColumnsMenu({
  t,
  arranged,
  onChange,
}: {
  t: Table
  arranged: Arranged[]
  onChange: (next: Arranged[]) => void
}) {
  const hidden = arranged.filter((a) => a.hidden).length
  return (
    <Menu closeOnItemClick={false} position="bottom-start">
      <Menu.Target>
        <Button size="xs" variant="default" leftSection={<Columns3 size={14} />}>
          Columns {hidden ? `(${arranged.length - hidden} of ${arranged.length})` : ''}
        </Button>
      </Menu.Target>
      <Menu.Dropdown mah={420}>
        {arranged.map((a) => (
          <Menu.Item key={a.column}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <Checkbox
                size="xs"
                label={t.columns.find((c) => c.name === a.column)?.label ?? a.column}
                checked={!a.hidden}
                onChange={(e) =>
                  onChange(
                    arranged.map((x) =>
                      x.column === a.column ? { ...x, hidden: !e.currentTarget.checked } : x
                    )
                  )
                }
              />
              <Checkbox
                size="xs"
                aria-label={`Pin ${a.column}`}
                label="pin"
                checked={!!a.frozen}
                onChange={(e) =>
                  onChange(
                    arranged.map((x) =>
                      x.column === a.column ? { ...x, frozen: e.currentTarget.checked } : x
                    )
                  )
                }
              />
            </Group>
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}

export function KindSwitch({
  value,
  onChange,
}: {
  value: string
  onChange: (kind: 'grid' | 'gallery' | 'kanban') => void
}) {
  return (
    <SegmentedControl
      size="xs"
      aria-label="View"
      value={value}
      onChange={(v) => onChange(v as 'grid')}
      data={[
        { value: 'grid', label: 'Grid' },
        { value: 'gallery', label: 'Gallery' },
        { value: 'kanban', label: 'Kanban' },
      ]}
    />
  )
}

export function GroupSelect({
  t,
  value,
  onChange,
}: {
  t: Table
  value?: string
  onChange: (column: string | undefined) => void
}) {
  return (
    <Select
      size="xs"
      w={180}
      aria-label="Group by"
      placeholder="Group by…"
      clearable
      value={value ?? null}
      leftSection={<Layers size={14} />}
      data={t.columns
        .filter(
          (c) =>
            c.column?.can_select &&
            !c.system &&
            (c.choices || c.relation || ['boolean', 'text', 'date', 'integer'].includes(c.kind))
        )
        .map((c) => ({ value: c.name, label: c.label }))}
      onChange={(v) => onChange(v ?? undefined)}
    />
  )
}

/** A table's saved layouts: each a row of platform.layouts, saved and removed as shown statements. */
export function LayoutsMenu(props: {
  t: Table
  layouts: LayoutRow[]
  search: ListSearch
  onApply: (layout: LayoutRow) => void
  me: string
}) {
  const relation = ident(props.t.schema, props.t.table)
  const definition = {
    columns: props.search.view?.columns ?? [],
    filter: props.search.filter ?? { groups: [] },
    sort: props.search.sort ?? [],
    ...(props.search.group ? { group: { column: props.search.group } } : {}),
  }
  return (
    <Group gap={4}>
      <Menu position="bottom-start">
        <Menu.Target>
          <Button size="xs" variant="default">
            Layouts{props.layouts.length ? ` (${props.layouts.length})` : ''}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {props.layouts.length === 0 && <Menu.Label>No saved layout</Menu.Label>}
          {props.layouts.map((layout) => (
            <Menu.Item
              key={layout.id}
              onClick={() => props.onApply(layout)}
              rightSection={
                layout.created_by === props.me && (
                  <ActionIcon
                    size="xs"
                    variant="subtle"
                    color="red"
                    aria-label={`Remove layout ${layout.name}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      propose({
                        title: `Remove layout ${layout.name}`,
                        statements: [layoutRemoveStatement(layout.id, layout.version)],
                      })
                    }}
                  >
                    <Trash2 size={12} />
                  </ActionIcon>
                )
              }
            >
              {layout.name}{' '}
              <Text span size="xs" c="dimmed">
                {layout.shared_with ? `shared with ${layout.shared_with}` : 'yours'}
              </Text>
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
      <AskName
        label="Save layout"
        field="Layout name"
        onName={(name) =>
          propose({
            title: `Save layout ${name}`,
            statements: [
              layoutStatement(relation, { name, kind: props.search.kind ?? 'grid', definition }),
            ],
          })
        }
      />
    </Group>
  )
}

export function CsvMenu({
  onExport,
  onImport,
  mayImport,
}: {
  onExport: () => void
  onImport: (file: File) => void
  mayImport: boolean
}) {
  return (
    <Group gap={4}>
      <Button size="xs" variant="default" onClick={onExport}>
        Export CSV
      </Button>
      {mayImport && (
        <FileButton accept="text/csv,.csv" onChange={(file) => file && onImport(file)}>
          {(props) => (
            <Button size="xs" variant="default" {...props}>
              Import CSV
            </Button>
          )}
        </FileButton>
      )}
    </Group>
  )
}
