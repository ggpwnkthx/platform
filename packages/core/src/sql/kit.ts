/**
 * The SQL the platform writes, as text: every name in it is quoted, every value an inlined
 * literal, so a statement can be shown before it runs, and run by whichever connection the
 * caller holds. No package: PostgreSQL's two quoting rules are a doubled `"` in a name and
 * a doubled `'` in a literal.
 */
export class Sql {
  constructor(readonly text: string) {}
}

/** Text that is SQL already: a keyword, or the owner's own words. */
export const raw = (text: string) => new Sql(text)

export class InvalidName extends Error {
  constructor(message = 'Not a valid PostgreSQL name') {
    super(message)
    this.name = 'InvalidName'
  }
}

const bytes = (text: string) => new TextEncoder().encode(text).length

/** A quoted identifier, or a qualified one. PostgreSQL holds names to 63 bytes. */
export function id(...names: string[]) {
  for (const name of names)
    if (!name || name.includes('\0') || bytes(name) > 63) throw new InvalidName()
  return new Sql(names.map((name) => `"${name.replaceAll('"', '""')}"`).join('.'))
}
export const ident = (...names: string[]) => id(...names).text

/**
 * A value, as a literal: a number as itself, a word in quotes, and a thing that is neither
 * written as the JSON it is. A value is never bound here: the statement is shown as text,
 * and it is the text that runs.
 */
export const lit = (value: unknown) => {
  if (value === null || value === undefined) return raw('NULL')
  if (typeof value === 'number') return raw(String(value))
  if (typeof value === 'bigint') return raw(value.toString())
  if (typeof value === 'boolean') return raw(value ? 'true' : 'false')
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return raw(`'${text.replaceAll("'", "''")}'`)
}

/** A list of fragments, held together by what separates them. */
export const list = (items: Sql[], between = ', ') =>
  raw(items.map((item) => item.text).join(between))

/** What a template may hold: a fragment, or nothing at all. */
export type Part = Sql | '' | false | null | undefined

export interface Builder {
  (strings: TemplateStringsArray, ...parts: Part[]): Sql
  /** Text that is SQL already. */
  raw(text: string): Sql
}

function template(strings: TemplateStringsArray, ...parts: Part[]) {
  let text = strings[0]!
  parts.forEach((part, at) => {
    if (part && !(part instanceof Sql)) throw new TypeError('Only a name, a literal or SQL goes in')
    text += (part ? part.text : '') + strings[at + 1]
  })
  return new Sql(text)
}

/** The SQL of a statement, as it is written: a template, and the text that is already SQL. */
export const sql: Builder = Object.assign(template, { raw })

/** One statement, as text. */
export const stmt = (strings: TemplateStringsArray, ...parts: Part[]) =>
  `${sql(strings, ...parts).text};`

/** A role a privilege or a policy names, or PUBLIC when it names the world. */
export function grantee(name: string) {
  const who = name.trim()
  if (!who) throw new InvalidName('Choose who receives it')
  return who.toLowerCase() === 'public' ? raw('PUBLIC') : id(who)
}

/**
 * A name PostgreSQL would give, held to the length it holds names to: 63 bytes, and not
 * one character more. A name cut here is cut on a character, as PostgreSQL's own is.
 */
export function pgName(name: string): string {
  if (bytes(name) <= 63) return name
  let out = ''
  let used = 0
  for (const char of name) {
    const size = bytes(char)
    if (used + size > 63) break
    out += char
    used += size
  }
  return out
}

/**
 * A name the catalog writes as a qualified one, written again as the platform's own: each
 * part read as PostgreSQL wrote it, and quoted as PostgreSQL would. The catalog's text is
 * never passed through: a name that is not one is refused.
 */
export function qualified(text: string, what = 'object') {
  const parts = splitQualified(text.trim(), what)
  return id(...parts)
}

/** The parts of a qualified name, as PostgreSQL wrote them: bare, or quoted with a doubled quote. */
function splitQualified(text: string, what: string): string[] {
  if (!text) throw new InvalidName(`Choose one of the schema's ${what}s`)
  const parts: string[] = []
  let at = 0
  while (at < text.length) {
    let part = ''
    if (text[at] === '"') {
      at++
      while (at < text.length) {
        if (text[at] !== '"') {
          part += text[at]
          at++
          continue
        }
        if (text[at + 1] === '"') {
          part += '"'
          at += 2
          continue
        }
        at++
        break
      }
    } else {
      while (at < text.length && text[at] !== '.') {
        part += text[at]
        at++
      }
    }
    if (!part) throw new InvalidName(`Choose one of the schema's ${what}s`)
    parts.push(part)
    if (at >= text.length) break
    if (text[at] !== '.') throw new InvalidName(`Choose one of the schema's ${what}s`)
    at++
    if (at >= text.length) throw new InvalidName(`Choose one of the schema's ${what}s`)
  }
  return parts
}
