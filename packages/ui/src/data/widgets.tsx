import { JsonInput, MultiSelect, Select } from '@mantine/core'
import { findRows, namesOf, type RelationPath, type TableColumn } from '@platform/core'
import type { WidgetProps } from '@rjsf/utils'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSession } from '../session/session.ts'
import { rendererFor } from './renderers.ts'
import type { Row } from './table.ts'

/**
 * The inputs a row's form needs beside Mantine's own: a row a key points at, the rows a
 * row is linked to, a JSON document, a list of words. Each is one Mantine input.
 */
type Target = { schema: string; table: string; column?: string }
const optionsOf = (rows: { id: string; label: string }[]) =>
  rows.map((r) => ({ value: r.id, label: r.label }))

function useTargets(target: Target, words: string, held: string[]) {
  const signed = useSession()
  const found = useQuery({
    queryKey: ['targets', target, words],
    queryFn: () =>
      findRows(signed.db, signed.catalog, target.schema, target.table, words, 25, target.column),
  })
  const named = useQuery({
    queryKey: ['names', target, held],
    queryFn: () =>
      namesOf(signed.db, signed.catalog, target.schema, target.table, held, target.column),
  })
  const all = new Map([...(named.data ?? []), ...(found.data ?? [])].map((r) => [r.id, r]))
  return optionsOf([...all.values()])
}

function RelationWidget(props: WidgetProps) {
  const target = props.options.target as Target
  const [words, setWords] = useState('')
  const value = (props.value as string | null) ?? null
  const data = useTargets(target, words, value ? [value] : [])
  return (
    <Select
      label={props.label}
      description={props.schema.description}
      required={props.required}
      disabled={props.disabled || props.readonly}
      searchable
      clearable
      data={data}
      value={value}
      onSearchChange={setWords}
      onChange={(next) => props.onChange(next ?? undefined)}
      nothingFoundMessage="No such row"
    />
  )
}

function LinksWidget(props: WidgetProps) {
  const path = props.options.path as RelationPath
  const [words, setWords] = useState('')
  const value = (props.value as string[] | undefined) ?? []
  const data = useTargets(
    { schema: path.target_schema, table: path.target_table, column: path.target_column },
    words,
    value
  )
  return (
    <MultiSelect
      label={props.label}
      description={props.schema.description}
      disabled={props.disabled || props.readonly}
      searchable
      data={data}
      value={value}
      onSearchChange={setWords}
      onChange={(next) => props.onChange(next)}
      nothingFoundMessage="No such row"
    />
  )
}

function JsonWidget(props: WidgetProps) {
  const [text, setText] = useState(() =>
    props.value === undefined ? '' : JSON.stringify(props.value, null, 2)
  )
  return (
    <JsonInput
      label={props.label}
      description={props.schema.description}
      required={props.required}
      disabled={props.disabled || props.readonly}
      value={text}
      autosize
      minRows={3}
      formatOnBlur
      validationError="Not JSON"
      onChange={(next) => {
        setText(next)
        try {
          props.onChange(next.trim() ? JSON.parse(next) : undefined)
        } catch {
          // Not JSON yet: the reader is still writing it.
        }
      }}
    />
  )
}

/**
 * A value the site's own renderer draws, in a row's form. The renderer is asked for by
 * name; a name the site does not have, or a renderer that draws nothing, leaves the value
 * as it is: the field is only shown, and showing it wrongly is worse than showing it
 * plainly. A value that may be written is written through the renderer: it is given the
 * writing, and a renderer that does not write leaves the value alone.
 */
function RenderedWidget(props: WidgetProps) {
  const said = props.options as {
    renderer?: string
    options?: Record<string, unknown>
    column?: TableColumn
    row?: Row
  }
  const value = props.value
  const plain = (
    <>
      {value === null || value === undefined
        ? ''
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value)}
    </>
  )
  const renderer = rendererFor(said.renderer)
  if (!renderer || !said.column) return plain
  const drawn = renderer({
    value,
    column: said.column,
    row: said.row ?? {},
    options: said.options ?? {},
    write: props.readonly ? undefined : (next: unknown) => props.onChange(next),
  })
  return <>{drawn === null || drawn === undefined ? plain : drawn}</>
}

export const widgets = {
  relation: RelationWidget,
  links: LinksWidget,
  json: JsonWidget,
  rendered: RenderedWidget,
}
