import {
  Box,
  CloseButton,
  Group,
  Popover,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core'
import { type Condition, type Filter, type Operator, valueless } from '@platform/core'
import { Filter as FilterIcon, Plus } from 'lucide-react'
import { useMemo } from 'react'
import { TargetPicker } from '../Picker.tsx'
import type { Field } from '../records.ts'
import { operatorWords } from '../table.ts'
import { control, ToolButton } from '../../ui/controls.tsx'
import {
  begin,
  type Choice,
  chosen,
  choices,
  listed,
  quantifierWord,
  quantifiers,
  typed,
  written,
} from './filter.ts'

/**
 * The conditions the rows in view are held to, in groups: every group is asked.
 *
 * A condition's choices are drawn in the popover, and their lists of options are kept
 * inside it (`withinPortal: false`): a list drawn in a portal of its own lies outside the
 * popover, so choosing from it counts as a click outside, and the filter would close under
 * the reader's hand before they could go on to the value.
 */
export function FilterButton({
  fields,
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
  const first: Choice = { field: fields[0]! }
  return (
    <Popover position="bottom-start" width={720} trapFocus>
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
              {group.conditions.map((cond, n) => (
                <ConditionRow
                  key={`${cond.column}-${n}`}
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
                onClick={() =>
                  setGroup(at, {
                    ...group,
                    conditions: [...group.conditions, begin(first)],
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
                  groups: [...filter.groups, { any: false, conditions: [begin(first)] }],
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

/**
 * One condition: what is asked, how, and of what. A relation may be asked of the rows it
 * reaches — of their keys, with a picker that names them, or of their own columns, which
 * is how a filter says what it means in words rather than in keys.
 */
function ConditionRow({
  fields,
  condition,
  onChange,
}: {
  fields: Field[]
  condition: Condition
  onChange: (next: Condition | null) => void
}) {
  const offered = useMemo(() => choices(fields), [fields])
  const choice = chosen(offered, condition)
  const inner = choice?.inner
  return (
    <Group gap={6} wrap="nowrap">
      <Select
        {...control}
        comboboxProps={{ withinPortal: false }}
        aria-label="Column"
        w={200}
        data={offered.map((one, at) => ({
          value: String(at),
          label: one.inner ? `${one.field.label} › ${one.inner.label}` : one.field.label,
        }))}
        value={choice ? String(offered.indexOf(choice)) : null}
        onChange={(v) => {
          const next = v === null ? undefined : offered[Number(v)]
          if (next) onChange(begin(next))
        }}
      />
      {choice && inner && condition.where ? (
        <Reached
          field={choice.field}
          inner={inner}
          where={condition.where}
          column={condition.column}
          op={condition.op}
          onChange={onChange}
        />
      ) : (
        <Plain field={choice?.field} condition={condition} onChange={onChange} />
      )}
      <CloseButton aria-label="Remove the condition" onClick={() => onChange(null)} />
    </Group>
  )
}

/** What a condition asks of the rows a relation reaches: how many answer it, and their own column. */
function Reached({
  field,
  inner,
  where,
  column,
  op,
  onChange,
}: {
  field: Field
  inner: Field
  where: Condition
  column: string
  op: Operator
  onChange: (next: Condition | null) => void
}) {
  const set = (patch: { op?: Operator; where?: Condition }) =>
    onChange({ column, op, value: null, where, ...patch })
  return (
    <>
      <Select
        {...control}
        comboboxProps={{ withinPortal: false }}
        aria-label="Rows"
        w={170}
        data={quantifiers(field).map((one) => ({
          value: one,
          label: quantifierWord(field, one),
        }))}
        value={op}
        onChange={(v) => {
          const next = quantifiers(field).find((one) => one === v)
          if (next) set({ op: next })
        }}
      />
      <Select
        {...control}
        comboboxProps={{ withinPortal: false }}
        aria-label="Condition"
        w={130}
        data={inner.operators.map((one) => ({ value: one, label: operatorWords[one] ?? one }))}
        value={where.op}
        onChange={(v) => {
          const next = inner.operators.find((one) => one === v)
          if (next) set({ where: { ...where, op: next } })
        }}
      />
      {!valueless.includes(where.op) && (
        <TextInput
          {...control}
          aria-label="Value"
          flex={1}
          value={written(where.value)}
          placeholder={listed(where.op) ? 'values, comma between' : ''}
          onChange={(e) =>
            set({ where: { ...where, value: typed(where.op, e.currentTarget.value) } })
          }
        />
      )}
    </>
  )
}

/** What a condition asks of a column itself: its keys, where it is a relation the reader may read. */
function Plain({
  field,
  condition,
  onChange,
}: {
  field: Field | undefined
  condition: Condition
  onChange: (next: Condition | null) => void
}) {
  const set = (patch: Partial<Condition>) =>
    onChange({ column: condition.column, op: condition.op, value: condition.value, ...patch })
  const many = listed(condition.op)
  // The rows the condition holds, as a picker holds them: every one, or the one.
  const held = [condition.value]
    .flat()
    .filter((one) => one !== null && one !== undefined && one !== '')
    .map(String)
  return (
    <>
      <Select
        {...control}
        comboboxProps={{ withinPortal: false }}
        aria-label="Condition"
        w={140}
        data={(field?.operators ?? []).map((one) => ({
          value: one,
          label: operatorWords[one] ?? one,
        }))}
        value={condition.op}
        onChange={(v) => {
          const next = field?.operators.find((one) => one === v)
          if (next) set({ op: next })
        }}
      />
      {!valueless.includes(condition.op) &&
        (field?.reach ? (
          <Box flex={1} miw={0}>
            <TargetPicker
              target={field.reach.target}
              single={!many}
              value={many ? held : held.slice(0, 1)}
              onChange={(ids) => set({ value: many ? ids : (ids[0] ?? '') })}
              ariaLabel="Rows"
              withinPortal={false}
            />
          </Box>
        ) : (
          <TextInput
            {...control}
            aria-label="Value"
            flex={1}
            value={written(condition.value)}
            placeholder={many ? 'ids or values, comma between' : ''}
            onChange={(e) => set({ value: typed(condition.op, e.currentTarget.value) })}
          />
        ))}
    </>
  )
}
