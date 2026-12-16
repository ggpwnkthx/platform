import type { Filter } from '@platform/core'
import { settings, useSetting } from '../session/settings.ts'
import { type Options, readFilter, type Widget } from './model.ts'

/**
 * What a widget is drawn with: the legend that names its series, the lines its marks stand
 * on, and the tip that follows the pointer. A widget is saved with what its maker chose,
 * and a reader may choose otherwise for themselves — a choice of their own, kept with their
 * settings in the database (`platform.settings`) and not in the dashboard, so that reading
 * a dashboard writes nothing to it and a reader's choice follows them to the next browser.
 *
 * A reader keeps two kinds of choice beside a dashboard: how each of its widgets is drawn
 * (here), and what narrows the rows of each relation it is drawn from (`scope.ts`). Both
 * are kept under one name, so that one is not written over by the other.
 */

/** What a widget is drawn with, as it is drawn. */
export interface Look {
  legend: boolean
  grid: boolean
  tooltip: boolean
}

/** What a widget is drawn with where nothing says otherwise. */
export const usual: Look = { legend: true, grid: true, tooltip: true }

/** Each of the three, by name. */
export const looks = ['legend', 'grid', 'tooltip'] as const satisfies readonly (keyof Look)[]

/** What each is called to a reader. */
export const lookWords: Record<keyof Look, string> = {
  legend: 'Legend',
  grid: 'Grid lines',
  tooltip: 'Tip that follows the pointer',
}

/** The look a widget was saved with, over what is usual. */
export function lookOf(widget: Widget): Look {
  const saved = widget.options ?? {}
  return {
    legend: typeof saved.legend === 'boolean' ? saved.legend : usual.legend,
    grid: typeof saved.grid === 'boolean' ? saved.grid : usual.grid,
    tooltip: typeof saved.tooltip === 'boolean' ? saved.tooltip : usual.tooltip,
  }
}

/** What is left of a choice once what it says is what the widget was saved with. */
export function apart(chosen: Options, saved: Look): Options {
  const own: Options = {}
  for (const key of looks)
    if (chosen[key] !== undefined && chosen[key] !== saved[key]) own[key] = chosen[key]
  return own
}

/** What a reader keeps of a dashboard: how each of its widgets is drawn, and what narrows each of its relations. */
export interface Kept {
  /** A choice of how a widget is drawn, by the id of the widget. */
  widgets?: Record<string, Options>
  /** What narrows the rows of a relation, by its two names (`relationKey`). */
  scopes?: Record<string, Filter>
}

/** The name a reader's choices of a dashboard are kept under in their settings. */
export const keptName = (dashboard: string) => `dashboard.${dashboard}`

/** What was kept, as far as it is a choice for each of some widgets and a filter of each of some relations; nothing where it is not. */
export function keptOf(value: unknown): Kept {
  const held = (value as Kept | null | undefined) ?? {}
  const read: Kept = {}
  const widgets = held.widgets
  if (widgets && typeof widgets === 'object' && !Array.isArray(widgets)) {
    const own: Record<string, Options> = {}
    for (const [id, one] of Object.entries(widgets)) {
      if (!one || typeof one !== 'object') continue
      const options: Options = {}
      for (const key of looks) {
        const chosen = (one as Options)[key]
        if (typeof chosen === 'boolean') options[key] = chosen
      }
      if (Object.keys(options).length) own[id] = options
    }
    if (Object.keys(own).length) read.widgets = own
  }
  const scopes = held.scopes
  if (scopes && typeof scopes === 'object' && !Array.isArray(scopes)) {
    const own: Record<string, Filter> = {}
    for (const [key, one] of Object.entries(scopes)) {
      const filter = readFilter(one)
      // A scope that narrows nothing is no scope: it is forgotten rather than kept.
      if (filter?.groups.length) own[key] = filter
    }
    if (Object.keys(own).length) read.scopes = own
  }
  return read
}

/** Keeps what a reader has of a dashboard as it is now, and forgets what they have no longer. */
export function keep(dashboard: string, next: Kept): void {
  settings.set(keptName(dashboard), Object.keys(next).length ? next : undefined)
}

/**
 * The look a widget is drawn with, and the choosing of it.
 *
 * In the builder (`change` is given) a choice is the widget's own and is saved with the
 * dashboard. Everywhere else a choice is the reader's own: it is kept beside the dashboard
 * and laid over what was saved, and `own` says whether there is one to reset.
 */
export function useLook(
  dashboard: string | null,
  widget: Widget,
  change?: (options: Options | undefined) => void
) {
  const kept = useSetting(dashboard ? keptName(dashboard) : '')
  const saved = lookOf(widget)
  const own = dashboard ? (keptOf(kept).widgets?.[widget.id] ?? {}) : {}
  const look: Look = change ? saved : { ...saved, ...own }

  const choose = (patch: Partial<Look>) => {
    if (change) {
      const next = apart({ ...widget.options, ...patch }, usual)
      change(Object.keys(next).length ? next : undefined)
      return
    }
    if (!dashboard) return
    const all = keptOf(settings.get(keptName(dashboard)))
    const widgets = { ...all.widgets }
    const next = apart({ ...widgets[widget.id], ...patch }, saved)
    if (Object.keys(next).length) widgets[widget.id] = next
    else delete widgets[widget.id]
    keep(dashboard, {
      ...all,
      widgets: Object.keys(widgets).length ? widgets : undefined,
    })
  }

  const reset = () => {
    if (change) {
      change(undefined)
      return
    }
    if (!dashboard) return
    const all = keptOf(settings.get(keptName(dashboard)))
    const widgets = { ...all.widgets }
    delete widgets[widget.id]
    keep(dashboard, {
      ...all,
      widgets: Object.keys(widgets).length ? widgets : undefined,
    })
  }

  return {
    look,
    saved,
    /** Whether the reader has a choice of their own, or the widget's maker has one. */
    own: change ? !!widget.options : Object.keys(own).length > 0,
    choose,
    reset,
  }
}
