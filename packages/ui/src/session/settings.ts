import { settingRemoveStatement, settingStatement, settingsOf, type Db } from '@platform/core'
import { useSyncExternalStore } from 'react'

/**
 * The reader's settings: what they have chosen for themself, kept in the database they sign
 * in to (`platform.settings`, which shows a person their own and nobody else's), so that a
 * choice made in one browser is the choice in the next.
 *
 * They are read once, when the reader signs in, and held here. A choice is in force as soon
 * as it is made, and is written a moment after: a column dragged across a grid is many
 * choices, and one write. A write PostgreSQL refuses is told, and the choice stays for the
 * visit.
 */
export interface Known {
  /** The colour scheme: light, dark, or the system's. */
  scheme: 'light' | 'dark' | 'auto'
  /** The time zone PostgreSQL writes the reader's dates and times in, by its IANA name. */
  timeZone: string
  /** The page a sign-in opens on. */
  start: Start
  /** The most rows a list holds at once: the rows of a table, or a statement's answer. */
  rowsHeld: number
  /**
   * How a change made in a grid is written: shown as statements and run when the reader
   * says so, or written as it is made, as a spreadsheet writes, and taken back on request.
   */
  saving: 'review' | 'immediate'
}

/**
 * How many rows a list holds: what it holds when the reader has chosen no number, the fewest
 * and the most they may choose, and the number past which the page says what it may cost.
 * Every row a list holds is in the browser's memory, and is searched, sorted and drawn there.
 */
export const HELD = { usual: 5000, fewest: 100, most: 1_000_000, heavy: 50_000 } as const

/** The rows a list holds, from what was kept: a whole number within the bounds, or the usual. */
export const rowsHeld = (kept: unknown): number =>
  typeof kept === 'number' && Number.isFinite(kept)
    ? Math.min(HELD.most, Math.max(HELD.fewest, Math.round(kept)))
    : HELD.usual

/** Where a sign-in starts: a page of the interface, or the rows of one table. */
export type Start =
  | { page: 'workflow' }
  | { page: 'sql' }
  | { page: 'table'; schema: string; table: string }

/** The reader's sign-in, as far as a setting needs it: something to write through. */
export interface Writer {
  query: Db['query']
  /** A write goes where it is never asked twice (`connect.ts`). */
  exclusive?<T>(work: (db: Db) => Promise<T>): Promise<T>
}

/** The browser's own storage, where a list's columns were kept before the database kept them. */
export interface Shelf {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  removeItem(key: string): void
}

/** The name a list's arrangement is kept under. */
export const arrangementOf = (list: string) => `records.${list}`
const shelved = 'platform.records.'
/** How long a choice waits to be written, so that a drag is one write. */
const pause = 400

let db: Writer | null = null
let owner: string | null = null
let values: Record<string, unknown> = {}
let loads = 0
let refusal: (error: unknown) => void = () => undefined
const waiting = new Map<string, ReturnType<typeof setTimeout>>()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => void listener())

/** Writes a setting as it is now: the value, or its absence. */
const write = async (name: string): Promise<void> => {
  clearTimeout(waiting.get(name))
  waiting.delete(name)
  const to = db
  if (!to) return
  const { sql, parameters } =
    name in values ? settingStatement(name, values[name]) : settingRemoveStatement(name)
  const run = (one: Pick<Db, 'query'>) => one.query(sql, parameters)
  await (to.exclusive ? to.exclusive(run) : run(to)).then(
    () => undefined,
    (error) => refusal(error)
  )
}

/** Every choice that waits is written now, and not in a moment: the reader is leaving. */
const flush = async (): Promise<void> => void (await Promise.all([...waiting.keys()].map(write)))

export const settings = {
  /**
   * Reads the settings of the one who signed in. A sign-in that is renewed is the same
   * person's: what they chose a moment ago, and is not written yet, is still their choice.
   */
  async load(next: Writer, role: string, shelf: Shelf | null = browserShelf()) {
    if (role !== owner) {
      for (const timer of waiting.values()) clearTimeout(timer)
      waiting.clear()
    }
    const read = await settingsOf(next)
    for (const name of waiting.keys())
      if (name in values) read[name] = values[name]
      else delete read[name]
    db = next
    owner = role
    values = read
    if (shelf) adopt(shelf)
    loads += 1
    tell()
  },
  /** The reader has signed out: their choices are written, and are nobody's here. */
  clear() {
    void flush()
    db = null
    owner = null
    values = {}
    loads += 1
    tell()
  },
  get: <Name extends string>(name: Name) => values[name] as Value<Name> | undefined,
  /** Every setting, by name. */
  all: () => values,
  /** How many times the settings were read: a new reading is a new person, or a new sign-in. */
  loads: () => loads,
  /** Chooses: in force now, written in a moment. Nothing (`undefined`) forgets the choice. */
  set<Name extends string>(name: Name, value: Value<Name> | undefined) {
    const next = { ...values }
    if (value === undefined) delete next[name]
    else next[name] = value
    values = next
    clearTimeout(waiting.get(name))
    waiting.set(
      name,
      setTimeout(() => void write(name), pause)
    )
    tell()
  },
  /** Writes what waits now, and is done when it is written. */
  flush,
  /** Who is told when PostgreSQL refuses a write. */
  onRefused(told: (error: unknown) => void) {
    refusal = told
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}

/** What a setting holds: what it is known to hold, or whatever was kept under the name. */
type Value<Name extends string> = Name extends keyof Known ? Known[Name] : unknown

/**
 * The arrangements this browser kept, before the database did: each is the reader's now,
 * unless they have one of their own already, and the browser's copy is thrown away.
 */
function adopt(shelf: Shelf) {
  try {
    const keys = Array.from({ length: shelf.length }, (_, at) => shelf.key(at)).filter(
      (key): key is string => !!key?.startsWith(shelved)
    )
    for (const key of keys) {
      const name = arrangementOf(key.slice(shelved.length))
      const kept: unknown = JSON.parse(shelf.getItem(key) ?? 'null')
      shelf.removeItem(key)
      if (name in values || !Array.isArray(kept) || kept.length === 0) continue
      values = { ...values, [name]: kept }
      waiting.set(
        name,
        setTimeout(() => void write(name), pause)
      )
    }
  } catch {
    // A browser that keeps nothing, or kept something else, has nothing to hand over.
  }
}

const browserShelf = (): Shelf | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** A setting, as it is now. */
export const useSetting = <Name extends string>(name: Name) =>
  useSyncExternalStore(settings.subscribe, () => settings.get(name))
/** The most rows a list holds, as the reader has it now. */
export const useRowsHeld = () => rowsHeld(useSetting('rowsHeld'))
/** Whether a change made in a grid is written as it is made, without being shown first. */
export const useSaving = () => useSetting('saving') === 'immediate'
/** Every setting, as they are now. */
export const useSettings = () => useSyncExternalStore(settings.subscribe, settings.all)
/** How many times the settings were read. */
export const useSettingsRead = () => useSyncExternalStore(settings.subscribe, settings.loads)

/** The time zone the reader chose, or nothing: the server's own. */
export const zone = (): string => {
  const chosen = values.timeZone
  return typeof chosen === 'string' ? chosen : ''
}

/**
 * The statement that says the reader's time zone to a session, or gives the session back
 * the server's. PostgreSQL writes every `timestamptz` in the zone of the session, so the
 * rows, a search of them, a CSV and the answers to SQL all say a moment the same way.
 */
export const zoneStatement = (chosen: string) =>
  chosen
    ? { sql: `SELECT set_config('TimeZone', $1, false)`, parameters: [chosen] }
    : { sql: 'RESET TimeZone', parameters: [] }

/** A moment in the reader's time zone, as their browser writes one. */
export function momentOf(value: unknown): string {
  if (!value) return ''
  const moment = value instanceof Date ? value : new Date(String(value))
  try {
    return moment.toLocaleString(undefined, zone() ? { timeZone: zone() } : undefined)
  } catch {
    // A zone PostgreSQL knows and the browser does not: the browser's own.
    return moment.toLocaleString()
  }
}
