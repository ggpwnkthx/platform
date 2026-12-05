import {
  Button,
  CloseButton,
  Group,
  Popover,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core'
import { type Filter, valueless } from '@platform/core'
import { Filter as FilterIcon, Plus } from 'lucide-react'
import type { Field } from '../records.ts'
import { operatorWords } from '../table.ts'

/** The conditions the rows in view are held to, in groups: every group is asked. */
export function FilterButton({
  fields: columns,
  filter,
  onChange,
}: {
  fields: Field[]
  filter: Filter
  onChange: (filter: Filter) => void
}) {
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
                const column = columns.find((c) => c.name === cond.column)
                const choices = column?.operators ?? []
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
                          op: columns.find((c) => c.name === v)!.operators[0]!,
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
                        op: columns[0]!.operators[0]!,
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
                          op: columns[0]!.operators[0]!,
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
