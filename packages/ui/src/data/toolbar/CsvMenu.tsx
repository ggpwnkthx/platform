import { Button, FileButton, Group } from '@mantine/core'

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
      <Button size="xs" variant="default" onClick={onExport}>
        Export CSV
      </Button>
      {mayImport && onImport && (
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
