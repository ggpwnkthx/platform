import { Box, CloseButton, Group, Select, Stack } from '@mantine/core'
import type { Condition } from '@platform/core'
import type { Field } from '../records.ts'
import { operatorWords } from '../table.ts'
import { control } from '../../ui/controls.tsx'
import { asking, begin, mayFollow, quantifierWord, turned, ways, wayOf } from './filter.ts'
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
 * those rows hold — and then a line under it asks of a column of theirs, as this line asks
 * of a column of the table. That column may be a relation too, and so the lines go on, one
 * under another, as far as a condition may follow.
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
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      <Box flex={1} miw={0}>
        <Line fields={fields} condition={condition} followed={0} onChange={onChange} />
      </Box>
      <CloseButton mt={2} aria-label="Remove the condition" onClick={() => onChange(null)} />
    </Group>
  )
}

/**
 * A line of a condition: a column of the table it asks of, and what is asked. `followed`
 * is how many relations led to that table: none for the table in view. A line that asks of
 * what a relation's rows hold draws the line that asks it under itself.
 */
function Line({
  fields,
  condition,
  followed,
  onChange,
}: {
  fields: Field[]
  condition: Condition
  followed: number
  onChange: (next: Condition) => void
}) {
  const field = fields.find((one) => one.name === condition.column)
  // The last relation a condition may follow is asked of its rows, and not of theirs.
  const offered = field ? ways(field, mayFollow(followed)) : []
  const word = (way: (typeof offered)[number]) => ({
    value: way.value,
    label: way.reached ? quantifierWord(field!, way.op) : (operatorWords[way.op] ?? way.op),
  })
  const own = offered.filter((way) => !way.reached).map(word)
  const reached = offered.filter((way) => way.reached).map(word)
  const many = field?.reach?.many
  const their = followed > 0
  // A condition that asks what is not offered — a column that was taken away, a relation
  // followed further than one may be — is shown as it is until it is changed.
  const asked = wayOf(condition)
  const known = offered.some((way) => way.value === asked)
  const where = condition.where
  return (
    <Stack gap={6}>
      <Group gap={6} wrap="nowrap">
        <Select
          {...control}
          comboboxProps={inside}
          aria-label={their ? 'Their column' : 'Column'}
          placeholder={their ? 'Their column' : 'Column'}
          searchable
          openOnFocus={false}
          w={200 - 16 * followed}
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
          aria-label={their ? 'Their condition' : 'Condition'}
          w={reached.length || where ? 200 : 150}
          data={[
            ...(reached.length
              ? [
                  { group: many ? 'The rows themselves' : 'The row itself', items: own },
                  { group: many ? 'What the rows hold' : 'What the row holds', items: reached },
                ]
              : own),
            ...(known ? [] : [{ value: asked, label: operatorWords[condition.op] ?? asked }]),
          ]}
          value={asked}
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
      </Group>
      {where && (
        <Box pl="md">
          <Line
            fields={field?.reach?.fields ?? []}
            condition={where}
            followed={followed + 1}
            onChange={(next) => onChange(asking(condition, next))}
          />
        </Box>
      )}
    </Stack>
  )
}
