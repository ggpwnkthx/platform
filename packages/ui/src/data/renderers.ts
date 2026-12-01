import type { RendererChoice, Situation, TableColumn } from '@platform/core'
import type { ReactNode } from 'react'
import type { Row } from './table.ts'

/**
 * What a renderer is given: the value as the row holds it, the column that holds the
 * value, the row itself, and what the column's metadata says of the renderer. A column
 * that may be written is written through the renderer: it is given the writing.
 */
export interface Drawing {
  value: unknown
  column: TableColumn
  row: Row
  options: Record<string, unknown>
  /** Where a written value goes. It is there only when the column may be written. */
  write?: (value: unknown) => void
}

/** How a value is drawn, in the situation the column's metadata names. */
export type Renderer = (drawing: Drawing) => ReactNode

/** A site's renderers, by name. */
export type Renderers = Record<string, Renderer>

let registered: Renderers = {}

/**
 * A site's own renderers, by name. A column's metadata says which renderer draws it
 * where; the site says what that renderer draws. The interface asks for one by name and
 * never needs to know what it is.
 */
export const registerRenderers = (renderers: Renderers) => {
  registered = { ...registered, ...renderers }
}

/** The renderer of that name, if the site has one. */
export const rendererFor = (name: string | undefined): Renderer | undefined =>
  name ? registered[name] : undefined

/**
 * The renderer a column names for a situation, if the site has one. A name the site does
 * not have is not an error: the value is drawn as the interface has always drawn it.
 */
export const rendererOf = (column: TableColumn, situation: Situation) => {
  const choice = column.renderers?.[situation] as RendererChoice | undefined
  if (!choice) return undefined
  const renderer = rendererFor(choice.renderer)
  return renderer ? { renderer, choice } : undefined
}

/**
 * The value as the site's renderer draws it, or as the interface draws it. A renderer that
 * draws nothing draws nothing worth showing, so the value is drawn as it always was: the
 * reader is never left with an empty cell where a value is.
 */
export const drawnBy = (
  column: TableColumn,
  situation: Situation,
  value: unknown,
  row: Row,
  fallback: () => ReactNode
): ReactNode => {
  const drawn = rendererOf(column, situation)
  if (!drawn) return fallback()
  const content = drawn.renderer({ value, column, row, options: drawn.choice.options })
  return content === null || content === undefined ? fallback() : content
}
