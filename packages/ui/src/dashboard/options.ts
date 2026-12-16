import { settings, useSetting } from '../session/settings.ts'
import type { Options, Widget } from './model.ts'

/**
 * What a widget is drawn with: the legend that names its series, the lines its marks stand
 * on, and the tip that follows the pointer. A widget is saved with what its maker chose,
 * and a reader may choose otherwise for themselves — a choice of their own, kept with their
 * settings in the database (`platform.settings`) and not in the dashboard, so that reading
 * a dashboard writes nothing to it and a reader's choice follows them to the next browser.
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

/** What a reader keeps of the look of a dashboard's widgets: by the id of each widget. */
interface Kept {
  widgets?: Record<string, Options>
}

/** The name a dashboard's looks are kept under in the reader's settings. */
const nameOf = (dashboard: string) => `dashboard.${dashboard}`

/** What was kept, as far as it is a choice for each of some widgets; nothing where it is not. */
function keptOf(value: unknown): Record<string, Options> {
  const widgets = (value as Kept | null | undefined)?.widgets
  if (!widgets || typeof widgets !== 'object' || Array.isArray(widgets)) return {}
  const read: Record<string, Options> = {}
  for (const [id, one] of Object.entries(widgets)) {
    if (!one || typeof one !== 'object') continue
    const options: Options = {}
    for (const key of looks) {
      const held = (one as Options)[key]
      if (typeof held === 'boolean') options[key] = held
    }
    if (Object.keys(options).length) read[id] = options
  }
  return read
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
  const kept = useSetting(dashboard ? nameOf(dashboard) : '')
  const saved = lookOf(widget)
  const own = dashboard ? (keptOf(kept)[widget.id] ?? {}) : {}
  const look: Look = change ? saved : { ...saved, ...own }

  const choose = (patch: Partial<Look>) => {
    if (change) {
      const next = apart({ ...widget.options, ...patch }, usual)
      change(Object.keys(next).length ? next : undefined)
      return
    }
    if (!dashboard) return
    const all = { ...keptOf(settings.get(nameOf(dashboard))) }
    const next = apart({ ...all[widget.id], ...patch }, saved)
    if (Object.keys(next).length) all[widget.id] = next
    else delete all[widget.id]
    settings.set(nameOf(dashboard), Object.keys(all).length ? { widgets: all } : undefined)
  }

  const reset = () => {
    if (change) {
      change(undefined)
      return
    }
    if (!dashboard) return
    const all = { ...keptOf(settings.get(nameOf(dashboard))) }
    delete all[widget.id]
    settings.set(nameOf(dashboard), Object.keys(all).length ? { widgets: all } : undefined)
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
