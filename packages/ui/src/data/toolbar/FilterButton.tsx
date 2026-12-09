import { CloseButton, Group, Popover, Select, Stack, Switch, Text, TextInput } from '@mantine/core'
import { type Filter, valueless } from '@platform/core'
import { Filter as FilterIcon, Plus } from 'lucide-react'
import type { Field } from '../records.ts'
import { control, ToolButton } from '../../ui/controls.tsx'
import { operatorWords } from '../table.ts'

/**
 * The conditions the rows in view are held to, in groups: every group is asked.
 *
 * A condition's two choices are drawn in the popover, and their lists of options are kept
 * inside it (`withinPortal: false`): a list drawn in a portal of its own lies outside the
 * popover, so choosing from it counts as a click outside, and the filter would close under
 * the reader's hand before they could go on to the value.
 */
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
        <ToolButton variant={count ? 'light' : 'default'} leftSection={<FilterIcon size={14} />}>
          Filter{count ? ` (${count})` : ''}
        </ToolButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          {filter.groups.map((group, at) => (
            <Stack key={`group-${at}`} gap={6} p="xs" bg="var(--platform-surface)">
              <Group justify="space-between">
                <Switch
                  {...control}
                  label="Any one condition is enough"
                  checked={group.any}
                  onChange={(e) => setGroup(at, { ...group, any: e.currentTarget.checked })}
                />
                <CloseButton aria-label="Remove the group" onClick={() => setGroup(at, null)} />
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
                      {...control}
                      comboboxProps={{ withinPortal: false }}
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
                      {...control}
                      comboboxProps={{ withinPortal: false }}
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
                        {...control}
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
                    <CloseButton aria-label="Remove the condition" onClick={() => set(null)} />
                  </Group>
                )
              })}
              <ToolButton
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
              </ToolButton>
            </Stack>
          ))}
          <Group justify="space-between">
            <ToolButton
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
            </ToolButton>
            {count > 0 && (
              <ToolButton variant="subtle" onClick={() => onChange({ groups: [] })}>
                Clear
              </ToolButton>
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
