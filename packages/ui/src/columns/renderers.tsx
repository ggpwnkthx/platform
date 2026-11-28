import type { ReactNode } from 'react'
import type { CellProps, Column } from './types.ts'

/**
 * A renderer of a site's own: how a column is drawn, when its owner says so. The platform
 * offers the drawing of every kind of column, and a site may add its own beside them.
 */
export interface RendererOption {
  name: string
  label: string
  type: 'text' | 'number' | 'boolean' | 'icon' | 'colour'
  placeholder?: string
}

export interface Renderer {
  /** The name the owner chooses it by. */
  name: string
  /** What it is called, in the menu that chooses it. */
  label: string
  /** The kinds of column it may draw; none means any. */
  kinds?: string[]
  /** What it asks for, beside the column. */
  options?: RendererOption[]
  render(props: {
    value: unknown
    situation: 'list' | 'row'
    options: Record<string, unknown>
  }): ReactNode
}

const renderers: Renderer[] = []

/** Adds a renderer; one that takes the name of a renderer already held replaces it. */
export function registerRenderer(renderer: Renderer) {
  const held = renderers.findIndex((one) => one.name === renderer.name)
  if (held >= 0) renderers.splice(held, 1)
  renderers.push(renderer)
}

/** The renderers that may draw a column of that kind. */
export const renderersFor = (kind: string) =>
  renderers.filter((one) => !one.kinds || one.kinds.includes(kind))

/** How a value is drawn: by the owner's renderer, or by the kind of the column. */
export function Value(props: CellProps & { column: Column }) {
  const options = props.options ?? {}
  const chosen = renderersFor(props.column.kind).find((one) => one.name === options.renderer)
  if (!chosen) return props.column.type.cell(props)
  return chosen.render({ value: props.value, situation: props.situation, options })
}
