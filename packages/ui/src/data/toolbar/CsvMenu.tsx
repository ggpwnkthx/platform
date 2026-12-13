import { FileButton, Menu } from '@mantine/core'
import { FileSpreadsheet } from 'lucide-react'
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
    <Menu position="bottom-start">
      <Menu.Target>
        <ToolButton leftSection={<FileSpreadsheet size={14} />}>CSV</ToolButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={onExport}>Export the rows in view</Menu.Item>
        {mayImport && onImport && (
          <FileButton accept="text/csv,.csv" onChange={(file) => file && onImport(file)}>
            {(props) => <Menu.Item {...props}>Import rows from a file…</Menu.Item>}
          </FileButton>
        )}
      </Menu.Dropdown>
    </Menu>
  )
}
