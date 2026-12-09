import { MultiSelect, Select, type SelectProps } from '@mantine/core'
import type { RelationPath } from '@platform/core'
import type { WidgetProps } from '@rjsf/utils'
import { createElement, type ReactNode, useState } from 'react'
import { type Target, useTargetRows } from './targets.ts'
import type { Row, Table } from './table.ts'
import type { Widget } from './widgets.tsx'

/**
 * What a picker shows of a row, and how a row is named. The rows of a target are named
 * alike more often than one would think: a picker that may say more says what tells them
 * apart.
 */
export interface PickerConfig {
  /**
   * The columns shown beside the name of a row that is named like another. The rows of a
   * target are told apart by what says otherwise.
   */
  columns?: string[] | ((table: Table) => string[])
  /** How a row of the target is named. */
  name?: (row: Row, table: Table) => string
  /** How many rows the picker offers at once. */
  limit?: number
  /** Whether one row is chosen, or many. */
  single?: boolean
}

/**
 * The options a picker offers: the name of each row, and, for the rows named alike, what
 * tells them apart. A row named like another is named with what says otherwise.
 */
export const optionsOf = (
  rows: Row[],
  key: string,
  name: (row: Row) => string,
  beside: string[]
): { value: string; label: string }[] => {
  const names = rows.map((row) => name(row))
  const alike = new Set(names.filter((one, at) => names.indexOf(one) !== at))
  return rows.map((row, at) => {
    const said = alike.has(names[at]!)
      ? beside
          .map((column) => row[column])
          .filter((value) => value !== null && value !== undefined && value !== '')
          .join(' ')
      : ''
    return {
      value: String(row[key]),
      label: said ? `${names[at]} (${said})` : names[at]!,
    }
  })
}

/**
 * The rows of a target, chosen by the reader: a picker that browses the target's rows,
 * looks in every column the reader may search, and keeps the rows that are chosen among
 * the ones it offers.
 */
export function TargetPicker(
  props: {
    target: Target
    value: string[]
    onChange: (ids: string[]) => void
    label?: ReactNode
    description?: string
    required?: boolean
    disabled?: boolean
    readonly?: boolean
    /** What the input is called where no label is drawn beside it. */
    ariaLabel?: string
    /** What the input says while it holds nothing. */
    placeholder?: string
    /** The size of the input, where it stands among smaller ones than a form's. */
    size?: SelectProps['size']
    /**
     * Whether the list of rows is drawn in a portal of its own. Inside a popover it is not:
     * a list drawn outside the popover counts as a click outside, and the popover would
     * close under the reader's hand.
     */
    withinPortal?: boolean
  } & PickerConfig
) {
  const [words, setWords] = useState('')
  const { rows, table } = useTargetRows(props.target, {
    words,
    limit: props.limit ?? 50,
    columns: props.columns,
    held: props.value,
  })
  const key = props.target.column ?? 'id'
  const nameOf = (row: Row) => {
    if (props.name && table) return props.name(row, table)
    return String(row[table?.label ?? key] ?? row[key] ?? '')
  }
  const beside =
    typeof props.columns === 'function'
      ? table
        ? props.columns(table)
        : []
      : (props.columns ?? [])
  const data = optionsOf(rows, key, nameOf, beside)
  // A row that is chosen and was not read — one the reader may not see — is offered as its
  // key: a picker that cannot show what is chosen cannot show what is to be unchosen.
  const shown = new Set(data.map((one) => one.value))
  const options = [
    ...data,
    ...props.value.filter((id) => !shown.has(id)).map((id) => ({ value: id, label: id })),
  ]
  // What one row and many rows are chosen with alike: only the value and its writing differ.
  const input: Pick<
    SelectProps,
    | 'label'
    | 'description'
    | 'required'
    | 'disabled'
    | 'searchable'
    | 'filter'
    | 'data'
    | 'onSearchChange'
    | 'nothingFoundMessage'
    | 'comboboxProps'
    | 'aria-label'
    | 'placeholder'
    | 'size'
  > = {
    label: props.label,
    description: props.description,
    required: props.required,
    disabled: props.disabled || props.readonly,
    searchable: true,
    // The rows are searched where they are read, in every column the reader may search:
    // the picker does not search them again over the label, which would hide a row found
    // by a column other than its name.
    filter: ({ options }) => options,
    data: options,
    onSearchChange: setWords,
    nothingFoundMessage: 'No such row',
    comboboxProps: { withinPortal: props.withinPortal ?? true },
    'aria-label': props.ariaLabel,
    placeholder: props.value.length ? undefined : props.placeholder,
    size: props.size,
  }
  return props.single ? (
    <Select
      {...input}
      value={props.value[0] ?? null}
      onChange={(next) => props.onChange(next ? [next] : [])}
    />
  ) : (
    <MultiSelect {...input} value={props.value} onChange={(next) => props.onChange(next)} />
  )
}

/**
 * A picker of the rows of a target, as a widget of a form: the site says what it wants
 * to see of a row, and the interface draws it. A site that wants a picker of its own
 * shape writes a widget of its own and registers it by name.
 */
export const targetPicker =
  (config: PickerConfig = {}): Widget =>
  (props: WidgetProps) => {
    const path = props.options.path as RelationPath | undefined
    const target = props.options.target as Target | undefined
    const used =
      target ??
      (path
        ? {
            schema: path.target_schema,
            table: path.target_table,
            column: path.target_column,
          }
        : undefined)
    if (!used) return null
    const value = config.single
      ? (props.value as string | undefined)
        ? [props.value]
        : []
      : ((props.value as string[] | undefined) ?? [])
    return createElement(TargetPicker, {
      ...config,
      target: used,
      value,
      onChange: (next: string[]) =>
        config.single ? props.onChange(next[0] ?? undefined) : props.onChange(next),
      label: props.label,
      description: props.schema.description,
      required: props.required,
      disabled: props.disabled,
      readonly: props.readonly,
    })
  }
