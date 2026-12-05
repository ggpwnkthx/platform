import { SegmentedControl } from '@mantine/core'

/** The way the rows are shown: in a grid, as a gallery, or as stacks. */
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
