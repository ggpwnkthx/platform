/**
 * What a routine's body or a job's command touches, read from its text.
 *
 * PostgreSQL keeps no dependency for a body, so this is the best a reader of the text can
 * do, and it says so: what it finds is a *candidate* reference, which the page resolves
 * against the catalog and draws differently from an edge PostgreSQL records. It cannot see
 * what dynamic SQL touches, and it cannot tell a read from a write where the words do not
 * say — so a body that builds its statements at run time is reported as opaque, and nothing
 * is invented for it.
 *
 * This module is fetched when a body is first read, not with the pages: it is the one part
 * of the workflow that is a parser rather than a question asked of PostgreSQL.
 */

/** A name the text seems to touch, and how. */
export interface Reference {
  /** The name as the text writes it: qualified where it was, quoted as it was. */
  name: string
  /** reads, writes or calls: what the words around it say. */
  kind: 'reads' | 'writes' | 'calls'
}

/** What the text says: the references found, and whether the body hides what it touches. */
export interface Scanned {
  references: Reference[]
  /** The body builds statements at run time: what it touches cannot be read from the text. */
  opaque: boolean
}

/** The words that say what follows is read: the relation a query draws rows from. */
const READS = new Set(['from', 'join'])
/** The words that say what follows is written. */
const WRITES = new Set(['into', 'update', 'truncate', 'merge'])
/** The words that say what follows is run. */
const CALLS = new Set(['call', 'perform'])
/** Words that may follow one of those and are not a name. */
const SKIPPED = new Set(['only', 'table', 'materialized', 'view', 'if', 'exists', 'not', 'lateral'])
/** A bare or quoted identifier. */
const IDENTIFIER = /^(?:"(?:[^"]|"")*"|[A-Za-z_][A-Za-z0-9_$]*)$/

/** The text without its comments and its strings: what a name may be found in. */
function bare(text: string): string {
  return text
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1\$/g, " '' ")
    .replace(/'(?:[^']|'')*'/g, " '' ")
}

/** The names a WITH clause makes: they are the body's own, and not relations it touches. */
function commons(text: string): Set<string> {
  const names = new Set<string>()
  const pattern =
    /\b(?:with(?:\s+recursive)?|,)\s*("(?:[^"]|"")*"|[A-Za-z_][A-Za-z0-9_$]*)\s+as\s*\(/gi
  for (const [, name] of text.matchAll(pattern)) if (name) names.add(name.toLowerCase())
  return names
}

/**
 * What a body touches, by its words. A name is taken as it is written — qualified or not,
 * quoted or not — and the page resolves it against the catalog; a name that resolves to
 * nothing there is dropped rather than drawn.
 */
export function scan(body: string): Scanned {
  const text = bare(body)
  // A body that builds its statements at run time says nothing of what they touch.
  const opaque = /\bexecute\b/i.test(text) || /\bformat\s*\(/i.test(text)
  const own = commons(text)
  const references = new Map<string, Reference>()
  // The tokens of the text: identifiers, the dots between them, and everything else.
  const tokens = text.match(/"(?:[^"]|"")*"|[A-Za-z_][A-Za-z0-9_$]*|\.|[^\sA-Za-z_".]+/g) ?? []
  let said: Reference['kind'] | null = null
  let before = ''
  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at] as string
    const lower = token.toLowerCase()
    if (READS.has(lower)) said = before === 'delete' ? 'writes' : 'reads'
    else if (WRITES.has(lower)) said = 'writes'
    else if (CALLS.has(lower)) said = 'calls'
    else if (!said || SKIPPED.has(lower)) {
      // A word that says nothing of what follows, or one that is not a name, ends the look.
      if (said && !SKIPPED.has(lower)) said = null
      before = lower
      continue
    } else if (!IDENTIFIER.test(token)) {
      said = null
      before = lower
      continue
    } else {
      // A qualified name: this part, and each part that follows a dot.
      const parts = [token]
      while (tokens[at + 1] === '.' && IDENTIFIER.test(tokens[at + 2] ?? '')) {
        parts.push(tokens[at + 2] as string)
        at += 2
      }
      const name = parts.join('.')
      if (!own.has(name.toLowerCase())) {
        const key = `${said}:${name.toLowerCase()}`
        if (!references.has(key)) references.set(key, { name, kind: said })
      }
      said = null
    }
    before = lower
  }
  return { references: [...references.values()], opaque }
}
