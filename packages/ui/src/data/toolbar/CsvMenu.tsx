import { FileButton, Group } from '@mantine/core'
import { ToolButton } from '../../ui/controls.tsx'

/** A CSV file out of the rows in view, and one read back in as rows to add. */
export function CsvMenu({
  onExport,
  onImport,
  mayImport = false,
}: {
  onExport: () => void
  onImport?: (file: File) => void
  mayImport?: boolean
}) {
  return (
    <Group gap={4}>
      <ToolButton onClick={onExport}>Export CSV</ToolButton>
      {mayImport && onImport && (
        <FileButton accept="text/csv,.csv" onChange={(file) => file && onImport(file)}>
          {(props) => <ToolButton {...props}>Import CSV</ToolButton>}
        </FileButton>
      )}
    </Group>
  )
}
