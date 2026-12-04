import { id, InvalidName, lit, objectName, qualified, raw, type Sql, sql, stmt } from './kit.ts'

/**
 * Every kind of thing PostgreSQL keeps, said once: how it is named in a statement, and what
 * may be granted on it. RENAME, OWNER TO, COMMENT, DROP and GRANT are then one template each,
 * for all of them; a kind PostgreSQL adds is a row here, and not five functions beside it.
 *
 * How a statement names it:
 *   name:      "n"
 *   qualified: "s"."n"
 *   signature: as the catalog writes it, a routine's arguments and all
 *   on:        "n" ON "s"."t"
 *   part:      of a table, as "s"."t"."n"
 */
export const kinds = {
  schema: { by: 'name' },
  table: { by: 'qualified' },
  view: { by: 'qualified' },
  'materialized view': { by: 'qualified' },
  sequence: { by: 'qualified', privileges: ['USAGE', 'SELECT', 'UPDATE'] },
  type: { by: 'qualified', privileges: ['USAGE'] },
  domain: { by: 'qualified', privileges: ['USAGE'] },
  function: { by: 'signature', privileges: ['EXECUTE'] },
  procedure: { by: 'signature', privileges: ['EXECUTE'] },
  policy: { by: 'on' },
  trigger: { by: 'on' },
  column: { by: 'part' },
  constraint: { by: 'part' },
} as const

export type KindName = keyof typeof kinds

/** The kind a relation is, by the letter its catalog keeps. */
export const kindName = (kind = 'r') =>
  kind === 'v' ? 'view' : kind === 'm' ? 'materialized view' : 'table'

/** A thing by its kind and its place. */
export interface Ref {
  kind: KindName
  schema?: string
  table?: string
  name: string
}

/** A name a statement must hold: the owner's own words are not a name. */
export function named(name: unknown, what: string) {
  const text = String(name ?? '').trim()
  if (!text) throw new InvalidName(`Name the ${what}.`)
  return text
}

/** The word PostgreSQL writes a kind by. */
const word = (ref: Ref) => raw(ref.kind.toUpperCase())

/** The thing as a statement about it names it. */
export function place({ kind, schema, table, name }: Ref): Sql {
  const by = kinds[kind].by
  if (by === 'name') return id(name)
  if (by === 'qualified') return id(schema!, name)
  if (by === 'on') return sql`${id(name)} ON ${id(schema!, table!)}`
  if (by === 'part') return id(schema!, table!, name)
  // A routine's signature, as the catalog writes it: the arguments are part of its name.
  if (!name.trim() || /;|--|\/\*/.test(name))
    throw new InvalidName('Choose one of the schema’s objects')
  return raw(name.trim())
}

/**
 * The object as the catalog names it: a qualified name, written again as the platform's
 * own, or a routine's signature, which is the catalog's own.
 */
export const catalogPlace = (kind: KindName, name: string): Sql =>
  kinds[kind].by === 'signature' ? place({ kind, name }) : qualified(name)

/** A new name for the thing. */
export const renameOf = (ref: Ref, to: string, what: string = ref.kind) => {
  const name = id(objectName(to, what))
  return kinds[ref.kind].by === 'part'
    ? stmt`ALTER TABLE ${id(ref.schema!, ref.table!)} RENAME ${word(ref)} ${id(ref.name)} TO ${name}`
    : stmt`ALTER ${word(ref)} ${place(ref)} RENAME TO ${name}`
}

/** Who owns it. The owner administers it; a group is the owner to choose. */
export const ownerOf = (ref: Ref, to: string) =>
  stmt`ALTER ${word(ref)} ${place(ref)} OWNER TO ${id(named(to, 'owner'))}`

/** A comment on it, or none: an empty one takes the comment away. */
export const commentOn = (ref: Ref, note: string) =>
  stmt`COMMENT ON ${word(ref)} ${place(ref)} IS ${lit(note.trim() || null)}`

/** The thing taken away. PostgreSQL refuses while anything depends on it (RESTRICT). */
export const dropOf = (ref: Ref, options: { ifExists?: boolean } = {}) => {
  const exists = options.ifExists ? raw(' IF EXISTS') : raw('')
  return kinds[ref.kind].by === 'part'
    ? stmt`ALTER TABLE ${id(ref.schema!, ref.table!)} DROP ${word(ref)}${exists} ${id(ref.name)}`
    : stmt`DROP ${word(ref)}${exists} ${place(ref)}`
}
