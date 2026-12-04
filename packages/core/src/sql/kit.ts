import { type RawBuilder, sql as kysely } from 'kysely'
import { k } from '../rows/k.ts'

/**
 * The SQL the platform shows before it runs: Kysely's `sql` template, with its quoting of
 * names (`sql.id`) and of literals (`sql.lit`). A statement of the model is never bound —
 * PostgreSQL takes no parameters in DDL — so `stmt` refuses one that would be, and what is
 * shown is the text that runs.
 */
export type Sql = RawBuilder<unknown>

export class InvalidName extends Error {
  override name = 'InvalidName'
  constructor(message = 'Not a valid PostgreSQL name') {
    super(message)
  }
}

/** Text that is SQL already: a keyword, or the owner's own words. */
export const raw = (text: string): Sql => kysely.raw(text)

const bytes = (text: string) => new TextEncoder().encode(text).length

/** A quoted identifier, or a qualified one. PostgreSQL holds names to 63 bytes. */
export function id(...names: string[]): Sql {
  for (const name of names)
    if (!name || name.includes('\0') || bytes(name) > 63) throw new InvalidName()
  return kysely.id(...names)
}

/**
 * The name of an object the platform makes: a schema, a table, a column, and the other things
 * a schema holds. A role's name is not one of these — an address is a role, and `grantee` and
 * `id` hold it as it is.
 *
 * A name with a dot in it is refused. PostgreSQL would keep one, but the row browser reads a
 * name it is given as one name or as two, by its dots: a column called `a.b` would be read as
 * the column `b` of the table `a`, and a table called `a.b` as the table `b` of the schema
 * `a`. The platform does not make a name it cannot read back.
 */
export function objectName(name: unknown, what: string): string {
  const text = String(name ?? '').trim()
  if (!text) throw new InvalidName(`Name the ${what}.`)
  if (text.includes('.'))
    throw new InvalidName(
      `The ${what} ${text} has a dot in it: a name with a dot is read as two names, so Platform does not make one.`
    )
  return text
}

/** A value as a literal. Anything that is not a scalar is written as the JSON it is. */
export function lit(value: unknown): Sql {
  if (value === null || value === undefined) return raw('NULL')
  if (typeof value === 'bigint') return raw(value.toString())
  if (typeof value === 'number' || typeof value === 'boolean') return kysely.lit(value)
  return kysely.lit(typeof value === 'object' ? JSON.stringify(value) : String(value))
}

/** A list of fragments, held together by what separates them. */
export const list = (items: Sql[], between = ', '): Sql => kysely.join(items, raw(between))

/** What a template may hold: a fragment, or nothing at all. */
export type Part = Sql | '' | false | null | undefined

const isSql = (part: unknown): part is Sql =>
  typeof part === 'object' &&
  part !== null &&
  (part as { isRawBuilder?: unknown }).isRawBuilder === true

function template(strings: TemplateStringsArray, ...parts: Part[]): Sql {
  for (const part of parts)
    if (part && !isSql(part)) throw new TypeError('Only a name, a literal or SQL goes in')
  return kysely(strings, ...parts.map((part) => (part ? part : raw(''))))
}

export const sql = Object.assign(template, { raw })

/** The text of a fragment. */
export function text(fragment: Sql): string {
  const compiled = fragment.compile(k)
  if (compiled.parameters.length) throw new TypeError('A statement of the model binds nothing')
  return compiled.sql
}

/** A name as PostgreSQL would quote it. */
export const ident = (...names: string[]) => text(id(...names))

/** One statement, as text. */
export const stmt = (strings: TemplateStringsArray, ...parts: Part[]) =>
  `${text(template(strings, ...parts))};`

/** A role a privilege or a policy names, or PUBLIC when it names the world. */
export function grantee(name: string): Sql {
  const who = name.trim()
  if (!who) throw new InvalidName('Choose who receives it')
  return who.toLowerCase() === 'public' ? raw('PUBLIC') : id(who)
}

/** A name PostgreSQL would give, cut on a character to the 63 bytes it holds names to. */
export function pgName(name: string): string {
  let out = ''
  for (const char of name) {
    if (bytes(out + char) > 63) break
    out += char
  }
  return out
}

/**
 * A name the catalog writes as a qualified one (`schema.name`, either part quoted),
 * quoted again by the kit. The catalog's text is never passed through.
 */
export function qualified(written: string): Sql {
  const refused = () => new InvalidName("Choose one of the schema's objects")
  const parts = [...written.trim().matchAll(/"((?:[^"]|"")*)"|([^."]+)|(\.)/g)]
  const names: string[] = []
  let expectName = true
  for (const [, quoted, bare, dot] of parts) {
    if (dot) {
      if (expectName) throw refused()
      expectName = true
      continue
    }
    if (!expectName) throw refused()
    names.push(quoted !== undefined ? quoted.replaceAll('""', '"') : bare!)
    expectName = false
  }
  if (!names.length || expectName || parts.map((p) => p[0]).join('') !== written.trim())
    throw refused()
  return id(...names)
}
