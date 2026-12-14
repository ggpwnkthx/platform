import { Group, JsonInput, Popover, Select, Stack, TagsInput, TextInput } from '@mantine/core'
import type { RenderEditCellContentProps } from 'react-data-grid'
import { useState } from 'react'
import { control, ToolButton } from '../ui/controls.tsx'
import { type Target, useTargets } from './targets.ts'
import type { Row } from './table.ts'

/**
 * The editors of the cells a plain text box does not fit: the row a key points at, a JSON
 * document, and a list of words. Each writes its value through the cell's own `onRowChange`,
 * as the text editor does.
 *
 * Each draws its list or its document outside the cell, in a layer of its own, so the cell
 * does not clip it. A click in that layer is outside the cell as far as the grid is concerned,
 * so the columns these editors are on are told not to commit when a click lands outside them
 * (`commitOnOutsideClick`): they commit when their own input loses focus, or when a value is
 * chosen.
 */
type Cell = RenderEditCellContentProps<Row>

/** The row a column's key points at, chosen by name: the rows are looked for where they are read. */
export function RelationEditor({
  row,
  column,
  onRowChange,
  onClose,
  target,
}: Cell & { target: Target }) {
  const [words, setWords] = useState('')
  const value = row[column.key]
  const held = value === null || value === undefined ? [] : [String(value)]
  const options = useTargets(target, words, held)
  return (
    <Select
      {...control}
      aria-label={String(column.name)}
      autoFocus
      searchable
      clearable
      data={options}
      value={held[0] ?? null}
      onSearchChange={setWords}
      nothingFoundMessage="No such row"
      onChange={(next) => onRowChange({ ...row, [column.key]: next }, true)}
      onBlur={() => onClose(true)}
    />
  )
}

/** A JSON document, written in a box of its own: a cell is too small to write one in. */
export function JsonEditor({ row, column, onRowChange, onClose }: Cell) {
  const value = row[column.key]
  const [text, setText] = useState(() =>
    value === null || value === undefined ? '' : JSON.stringify(value, null, 2)
  )
  const [bad, setBad] = useState(false)
  const save = () => {
    if (!text.trim()) return void onRowChange({ ...row, [column.key]: null }, true)
    try {
      onRowChange({ ...row, [column.key]: JSON.parse(text) }, true)
    } catch {
      setBad(true)
    }
  }
  return (
    <Popover
      opened
      onChange={(open) => {
        // Dismissed — by Escape, or by a click elsewhere — the document is left as it was.
        if (!open) onClose(false)
      }}
      position="bottom-start"
      shadow="md"
      withinPortal
      trapFocus
    >
      <Popover.Target>
        <TextInput
          {...control}
          aria-label={String(column.name)}
          autoFocus
          readOnly
          value={text.replace(/\s+/g, ' ')}
        />
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <JsonInput
            label={String(column.name)}
            value={text}
            onChange={(next) => {
              setText(next)
              setBad(false)
            }}
            autosize
            minRows={6}
            maxRows={16}
            formatOnBlur
            error={bad ? 'Not JSON' : undefined}
            data-autofocus
          />
          <Group justify="flex-end" gap="xs">
            <ToolButton onClick={() => onClose(false)}>Cancel</ToolButton>
            <ToolButton variant="filled" onClick={save}>
              Save
            </ToolButton>
          </Group>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/** A list of words, as the tags of a field: each word is one of the list's values. */
export function TagsEditor({ row, column, onRowChange, onClose }: Cell) {
  const value = row[column.key]
  const [tags, setTags] = useState<string[]>(
    Array.isArray(value)
      ? value.map(String)
      : value === null || value === undefined
        ? []
        : [String(value)]
  )
  return (
    <TagsInput
      {...control}
      aria-label={String(column.name)}
      autoFocus
      value={tags}
      onChange={(next) => {
        setTags(next)
        // The cell's row follows what is typed, so that Enter writes the list as it stands.
        onRowChange({ ...row, [column.key]: next })
      }}
      onBlur={() => onClose(true)}
    />
  )
}
