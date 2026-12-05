import { Select } from '@mantine/core'
import { control } from '../../ui/controls.tsx'
import { Layers } from 'lucide-react'
import type { Field } from '../records.ts'

/** The column the rows are gathered by, or none. */
export function GroupSelect({
  fields,
  value,
  onChange,
}: {
  fields: Field[]
  value?: string
  onChange: (column: string | undefined) => void
}) {
  return (
    <Select
      {...control}
      w={180}
      aria-label="Group by"
      placeholder="Group by…"
      clearable
      value={value ?? null}
      leftSection={<Layers size={14} />}
      data={fields.map((c) => ({ value: c.name, label: c.label }))}
      onChange={(v) => onChange(v ?? undefined)}
    />
  )
}
