import { Box, CloseButton, Group, Select, Stack } from '@mantine/core'
import type { Condition } from '@platform/core'
import type { Field } from '../records.ts'
import { operatorWords } from '../table.ts'
import { control } from '../../ui/controls.tsx'
import { asking, begin, innerOf, quantifierWord, turned, ways, wayOf } from './filter.ts'
import { FilterValue } from './FilterValue.tsx'

/**
 * A condition's lists of options are kept inside the filter (`withinPortal: false`): a list
 * drawn in a portal of its own lies outside the popover, so choosing from it counts as a
 * click outside, and the filter would close under the reader's hand before they could go
 * on to the value.
 */
const inside = { withinPortal: false }

/**
 * One condition, made left to right: the column, what is asked of it, and the value.
 *
 * The first list holds the table's own columns and no more. A relation says in the second
 * what is asked of it: of the rows themselves, which are then picked by name, or of what
 * those rows hold — and then a second line asks of a column of theirs, as the first line
 * asks of a column of the table.
 */
export function FilterCondition({
  fields,
  condition,
  onChange,
}: {
  fields: Field[]
  condition: Condition
  onChange: (next: Condition | null) => void
}) {
  const field = fields.find((one) => one.name === condition.column)
  const offered = field ? ways(field) : []
  const inner = innerOf(field, condition)
  const where = condition.where
  const word = (way: (typeof offered)[number]) => ({
    value: way.value,
    label: way.reached ? quantifierWord(field!, way.op) : (operatorWords[way.op] ?? way.op),
  })
  const own = offered.filter((way) => !way.reached).map(word)
  const reached = offered.filter((way) => way.reached).map(word)
  return (
    <Stack gap={6}>
      <Group gap={6} wrap="nowrap">
        <Select
          {...control}
          comboboxProps={inside}
          aria-label="Column"
          placeholder="Column"
          searchable
          openOnFocus={false}
          w={200}
          data={fields.map((one) => ({ value: one.name, label: one.label }))}
          value={field?.name ?? null}
          onChange={(name) => {
            const next = fields.find((one) => one.name === name)
            if (next && next !== field) onChange(begin(next))
          }}
        />
        <Select
          {...control}
          comboboxProps={inside}
          aria-label="Condition"
          w={reached.length ? 200 : 150}
          data={
            reached.length
              ? [
                  {
                    group: field!.reach!.many ? 'The rows themselves' : 'The row itself',
                    items: own,
                  },
                  {
                    group: field!.reach!.many ? 'What the rows hold' : 'What the row holds',
                    items: reached,
                  },
                ]
              : own
          }
          value={wayOf(condition)}
          onChange={(value) => {
            const way = offered.find((one) => one.value === value)
            if (field && way) onChange(turned(field, condition, way))
          }}
        />
        {where ? (
          <Box flex={1} />
        ) : (
          <FilterValue
            field={field}
            op={condition.op}
            value={condition.value}
            onChange={(value) => onChange({ ...condition, value })}
          />
        )}
        <CloseButton aria-label="Remove the condition" onClick={() => onChange(null)} />
      </Group>
      {where && (
        <Group gap={6} wrap="nowrap" pl="md" pr={34}>
          <Select
            {...control}
            comboboxProps={inside}
            aria-label="Their column"
            placeholder="Their column"
            searchable
            openOnFocus={false}
            w={184}
            data={(field?.reach?.fields ?? []).map((one) => ({
              value: one.name,
              label: one.label,
            }))}
            value={inner?.name ?? null}
            onChange={(name) => {
              const next = field?.reach?.fields.find((one) => one.name === name)
              if (next && next !== inner) onChange(asking(condition, next))
            }}
          />
          <Select
            {...control}
            comboboxProps={inside}
            aria-label="Their condition"
            w={150}
            data={(inner?.operators ?? [where.op]).map((one) => ({
              value: one,
              label: operatorWords[one] ?? one,
            }))}
            value={where.op}
            onChange={(value) => {
              const op = inner?.operators.find((one) => one === value)
              if (inner && op)
                onChange({
                  ...condition,
                  where: turned(inner, where, { value: op, op, reached: false }),
                })
            }}
          />
          <FilterValue
            field={inner}
            op={where.op}
            value={where.value}
            onChange={(value) => onChange({ ...condition, where: { ...where, value } })}
          />
        </Group>
      )}
    </Stack>
  )
}
