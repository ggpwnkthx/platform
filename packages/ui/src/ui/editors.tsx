import type { RenderEditCellContentProps } from 'react-data-grid'

type Row = Record<string, unknown>
export interface Choice {
  value: unknown
  label: string
}

/** A cell's editor for one of a few values: the browser's own select, in the cell. */
export function ChoiceEditor({
  row,
  column,
  onRowChange,
  onClose,
  choices,
}: RenderEditCellContentProps<Row> & { choices: readonly Choice[] }) {
  const at = choices.findIndex((c) => c.value === row[column.key])
  return (
    <select
      aria-label={String(column.name)}
      // biome-ignore lint/a11y/noAutofocus: the editor opens where the reader asked for it
      autoFocus
      value={at < 0 ? '' : String(at)}
      onChange={(event) =>
        onRowChange(
          { ...row, [column.key]: choices[Number(event.target.value)]?.value ?? null },
          true
        )
      }
      onBlur={() => onClose(true)}
    >
      <option value="">—</option>
      {choices.map((c, i) => (
        <option key={c.label} value={String(i)}>
          {c.label}
        </option>
      ))}
    </select>
  )
}
export const yesNo: Choice[] = [
  { value: true, label: 'yes' },
  { value: false, label: 'no' },
]
