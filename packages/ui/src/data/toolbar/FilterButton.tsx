import { Box, CloseButton, Group, Popover, SegmentedControl, Stack, Text } from '@mantine/core'
import type { Filter } from '@platform/core'
import { Filter as FilterIcon, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Field } from '../records.ts'
import { control, ToolButton } from '../../ui/controls.tsx'
import { useEscapePopover } from '../../ui/layers.ts'
import { askedOf, begin, keyOf } from './filter.ts'
import { FilterCondition } from './FilterCondition.tsx'

type FilterGroup = Filter['groups'][number]

/**
 * The conditions the rows in view are held to, in groups: every group is asked.
 *
 * The panel holds the filter as it is being made, and gives on the filter that is asked:
 * a condition without its value is drawn, and narrows nothing until it has one. So the
 * panel opens on a condition ready to be made, and a condition left half made is gone when
 * it closes.
 */
export function FilterButton({
  fields,
  filter,
  onChange,
  label = 'Filter',
  opened: held,
  onOpenedChange,
}: {
  fields: Field[]
  filter: Filter
  onChange: (filter: Filter) => void
  /** What the button says; where more than one filter is made beside another. */
  label?: string
  /** Whether the panel is open, where the list opens it from a column's menu too. */
  opened?: boolean
  onOpenedChange?: (opened: boolean) => void
}) {
  const [own, setOwn] = useState(false)
  const opened = held ?? own
  const setOpened = (next: boolean) => {
    setOwn(next)
    onOpenedChange?.(next)
  }
  useEscapePopover(opened, () => setOpened(false))
  const [working, setWorking] = useState(filter)
  // The filter that is asked may change elsewhere — a layout, the address — and comes back
  // from here as well, a moment after it was given on. What was given on is not taken for
  // a change: it would undo the condition the reader has gone on making since.
  const [seen, setSeen] = useState(() => keyOf(filter))
  const given = useRef(new Set<string>())
  const now = keyOf(filter)
  if (now !== seen) {
    setSeen(now)
    if (!opened || !given.current.has(now)) {
      given.current.clear()
      setWorking(filter)
    }
  }
  const first = fields[0]
  const fresh = (): FilterGroup => ({ any: false, conditions: first ? [begin(first)] : [] })
  // The panel is never left with nothing to make a condition of.
  const change = (wanted: Filter) => {
    const next = wanted.groups.length || !first ? wanted : { groups: [fresh()] }
    const asked = askedOf(next)
    const key = keyOf(asked)
    setWorking(next)
    if (key === keyOf(askedOf(working))) return
    given.current.add(key)
    onChange(asked)
  }
  const setGroup = (at: number, group: FilterGroup | null) =>
    change({
      groups: working.groups.flatMap((g, i) =>
        i === at ? (group?.conditions.length ? [group] : []) : [g]
      ),
    })
  const count = filter.groups.reduce((n, g) => n + g.conditions.length, 0)
  const several = working.groups.length > 1
  return (
    <Popover
      position="bottom-start"
      width={720}
      trapFocus
      opened={opened}
      onChange={setOpened}
      onOpen={() => {
        if (!working.groups.length && first) setWorking({ groups: [fresh()] })
      }}
      onClose={() => setWorking(askedOf(working))}
    >
      <Popover.Target>
        <ToolButton
          variant={count ? 'light' : 'default'}
          leftSection={<FilterIcon size={14} />}
          // A popover that is told whether it is open is not opened by its target: it is.
          onClick={() => setOpened(!opened)}
        >
          {label}
          {count ? ` (${count})` : ''}
        </ToolButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          {working.groups.map((group, at) => (
            <Stack key={`group-${at}`} gap={6} p="xs" bg="var(--platform-surface)">
              {(several || group.conditions.length > 1) && (
                <Group justify="space-between" mih={26}>
                  {group.conditions.length > 1 ? (
                    <Group gap={6}>
                      <Text size="xs" c="dimmed">
                        A row meets
                      </Text>
                      <SegmentedControl
                        {...control}
                        aria-label="How many of the conditions a row meets"
                        data={[
                          { value: 'all', label: 'all of these' },
                          { value: 'any', label: 'any of these' },
                        ]}
                        value={group.any ? 'any' : 'all'}
                        onChange={(value) => setGroup(at, { ...group, any: value === 'any' })}
                      />
                    </Group>
                  ) : (
                    <Box />
                  )}
                  {several && (
                    <CloseButton aria-label="Remove the group" onClick={() => setGroup(at, null)} />
                  )}
                </Group>
              )}
              {group.conditions.map((cond, n) => (
                <FilterCondition
                  key={`condition-${n}`}
                  fields={fields}
                  condition={cond}
                  onChange={(next) =>
                    setGroup(at, {
                      ...group,
                      conditions: group.conditions.flatMap((c, i) =>
                        i === n ? (next ? [next] : []) : [c]
                      ),
                    })
                  }
                />
              ))}
              <ToolButton
                variant="subtle"
                leftSection={<Plus size={12} />}
                w="fit-content"
                disabled={!first}
                onClick={() =>
                  setGroup(at, { ...group, conditions: [...group.conditions, begin(first!)] })
                }
              >
                Condition
              </ToolButton>
            </Stack>
          ))}
          <Group justify="space-between">
            <ToolButton
              leftSection={<Plus size={12} />}
              disabled={!first}
              onClick={() => change({ groups: [...working.groups, fresh()] })}
            >
              Group of conditions
            </ToolButton>
            {askedOf(working).groups.length > 0 && (
              <ToolButton variant="subtle" onClick={() => change({ groups: [] })}>
                Clear
              </ToolButton>
            )}
          </Group>
          {several && (
            <Text size="xs" c="dimmed">
              A row is kept when it meets every group.
            </Text>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
