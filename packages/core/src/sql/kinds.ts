import { id, InvalidName, lit, qualified, raw, type Sql, sql, stmt } from './kit.ts'

/**
 * Every kind of thing PostgreSQL keeps, said once: the word it is written by, how it is
 * named in a statement, and what may be done to it. RENAME, OWNER TO, COMMENT, DROP and
 * GRANT are then one template each, for all of them; a kind PostgreSQL adds is a row here,
 * and not six functions beside it.
 */
export interface Spec {
  /** The word PostgreSQL writes it by. */
  word: string
  /**
   * How a statement names it:
   *   name:      "n"
   *   qualified: "s"."n"
   *   signature: as the catalog writes it, a routine's arguments and all
   *   on:        "n" ON "s"."t"
   *   part:      of a table, as "s"."t"."n"
   */
  by: 'name' | 'qualified' | 'signature' | 'on' | 'part'
  /** Whether it has an owner of its own. */
  owned?: boolean
  /** The privileges it may be granted, if it may be granted. */
  privileges?: readonly string[]
}

const tablePrivileges = [
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'TRUNCATE',
  'REFERENCES',
  'TRIGGER',
]
const relation = { by: 'qualified', owned: true, privileges: tablePrivileges } as const
const routine = { by: 'signature', owned: true, privileges: ['EXECUTE'] } as const
const type = { by: 'qualified', owned: true, privileges: ['USAGE'] } as const

export const kinds = {
  schema: { word: 'SCHEMA', by: 'name', owned: true, privileges: ['USAGE', 'CREATE'] },
  database: {
    word: 'DATABASE',
    by: 'name',
    owned: true,
    privileges: ['CONNECT', 'CREATE', 'TEMPORARY'],
  },
  role: { word: 'ROLE', by: 'name' },
  extension: { word: 'EXTENSION', by: 'name' },
  table: { word: 'TABLE', ...relation },
  view: { word: 'VIEW', ...relation },
  'materialized view': { word: 'MATERIALIZED VIEW', ...relation },
  index: { word: 'INDEX', by: 'qualified' },
  sequence: { word: 'SEQUENCE', ...relation, privileges: ['USAGE', 'SELECT', 'UPDATE'] },
  type: { word: 'TYPE', ...type },
  domain: { word: 'DOMAIN', ...type },
  function: { word: 'FUNCTION', ...routine },
  procedure: { word: 'PROCEDURE', ...routine },
  policy: { word: 'POLICY', by: 'on' },
  trigger: { word: 'TRIGGER', by: 'on' },
  column: { word: 'COLUMN', by: 'part' },
  constraint: { word: 'CONSTRAINT', by: 'part' },
} as const satisfies Record<string, Spec>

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

const spec = (ref: Ref): Spec => kinds[ref.kind]

/** A routine's signature, as the catalog writes it: the arguments are part of its name. */
const signature = (text: string) => {
  const name = text.trim()
  if (!name || /;|--|\/\*/.test(name)) throw new InvalidName('Choose one of the schema’s objects')
  return raw(name)
}

/** The thing as a statement about it names it. */
export function place(ref: Ref, by = spec(ref).by): Sql {
  if (by === 'name') return id(ref.name)
  if (by === 'qualified') return id(ref.schema!, ref.name)
  if (by === 'on') return sql`${id(ref.name)} ON ${id(ref.schema!, ref.table!)}`
  if (by === 'part') return id(ref.schema!, ref.table!, ref.name)
  return signature(ref.name)
}

/**
 * The object as the catalog names it: a qualified name, written again as the platform's
 * own, or a routine's signature, which is the catalog's own.
 */
export const catalogPlace = (kind: KindName, name: string): Sql =>
  kinds[kind].by === 'signature' ? signature(name) : qualified(name)

/** The kinds a privilege may be granted on, as the interface names them and as PostgreSQL does. */
export const grantKinds = {
  SEQUENCE: 'sequence',
  FUNCTION: 'function',
  PROCEDURE: 'procedure',
  TYPE: 'type',
  DOMAIN: 'domain',
} as const satisfies Record<string, KindName>
export type GrantKind = keyof typeof grantKinds

/** A new name for the thing. */
export const renameOf = (ref: Ref, to: string, what = ref.kind) => {
  const { word, by } = spec(ref)
  const name = id(named(to, what))
  if (by === 'part')
    return stmt`ALTER TABLE ${id(ref.schema!, ref.table!)} RENAME ${raw(word)} ${id(ref.name)} TO ${name}`
  return stmt`ALTER ${raw(word)} ${place(ref)} RENAME TO ${name}`
}

/** Who owns it. The owner administers it; a group is the owner to choose. */
export const ownerOf = (ref: Ref, to: string) => {
  const { word, owned } = spec(ref)
  if (!owned) throw new InvalidName(`A ${ref.kind} has no owner of its own.`)
  return stmt`ALTER ${raw(word)} ${place(ref)} OWNER TO ${id(named(to, 'owner'))}`
}

/** A comment on it, or none: an empty one takes the comment away. */
export const commentOn = (ref: Ref, note: string) => {
  const { word } = spec(ref)
  const by = ref.kind === 'constraint' ? 'on' : undefined
  return stmt`COMMENT ON ${raw(word)} ${place(ref, by)} IS ${lit(note.trim() || null)}`
}

/**
 * The thing taken away. PostgreSQL refuses while anything depends on it (RESTRICT), unless
 * CASCADE is asked for.
 */
export const dropOf = (ref: Ref, options: { ifExists?: boolean; cascade?: boolean } = {}) => {
  const { word, by } = spec(ref)
  const exists = options.ifExists ? raw(' IF EXISTS') : raw('')
  const cascade = options.cascade ? raw(' CASCADE') : raw('')
  if (by === 'part')
    return stmt`ALTER TABLE ${id(ref.schema!, ref.table!)} DROP ${raw(word)}${exists} ${id(ref.name)}${cascade}`
  return stmt`DROP ${raw(word)}${exists} ${place(ref)}${cascade}`
}
