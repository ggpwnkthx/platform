import { JsonInput, MultiSelect, Select } from '@mantine/core'
import type { RelationPath, TableColumn } from '@platform/core'
import type { WidgetProps } from '@rjsf/utils'
import type { ComponentType } from 'react'
import { useState } from 'react'
import { rendererFor } from './renderers.ts'
import { type Target, useTargets } from './targets.ts'
import type { Row } from './table.ts'

/** A field's input: the widget a form draws a field with. */
export type Widget = ComponentType<WidgetProps>
/** The widgets a form draws its fields with, by name. */
export type Widgets = Record<string, Widget>

/**
 * The inputs a row's form needs beside Mantine's own: a row a key points at, the rows a
 * row is linked to, a JSON document, a list of words. Each is one Mantine input.
 */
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

/** The interface's own widgets, by name. A site's own replace them, name for name. */
export const builtin: Widgets = {
  relation: RelationWidget,
  links: LinksWidget,
  json: JsonWidget,
  rendered: RenderedWidget,
}

let registered: Widgets = {}

/**
 * A site's own widgets, by name. The interface asks for a widget by name and never needs
 * to know what it is: a name the site has no widget for is drawn as the interface has
 * always drawn it.
 */
export const registerWidgets = (widgets: Widgets) => {
  registered = { ...registered, ...widgets }
}

/** The widgets of the site alone: the ones that replace the interface's. */
export const siteWidgets = (): Widgets => ({ ...registered })

/** The widget of that name: the site's own, or the interface's. */
export const widgetFor = (name: string): Widget | undefined => registered[name] ?? builtin[name]
