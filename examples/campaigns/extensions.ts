import { registerRenderers } from '@platform/ui/renderers'

/**
 * The campaigns' own renderers. A column's metadata names one of them by name, and the
 * interface asks for it by name: a name it has no renderer for is drawn as it always was.
 *
 * The module is imported for its side effects — the site plugin of `@platform/ui/vite`
 * imports the file the site's `platform.json` names — so this is where a site says what
 * its own columns look like.
 */

/** What a rule says, in the words the audience team uses. */
const operators: Record<string, string> = {
  '>': 'is more than',
  '>=': 'is at least',
  '<': 'is less than',
  '<=': 'is at most',
  '=': 'is',
}

/** What a rule says, in the words the audience team uses. */
const how = (said: unknown): string => {
  if (said === null || said === undefined) return 'is not set'
  if (typeof said !== 'object' || Array.isArray(said)) return `is ${String(said)}`
  return Object.entries(said as Record<string, unknown>)
    .map(([operator, value]) => `${operators[operator] ?? operator} ${String(value)}`)
    .join(' ')
}

registerRenderers({
  /** An audience's rule, as the audience team reads it: "visit_count is at least 2". */
  rule: ({ value }) => {
    if (value === null || value === undefined) return 'no rule'
    if (typeof value !== 'object' || Array.isArray(value)) return String(value)
    const rules = Object.entries(value as Record<string, unknown>)
    if (!rules.length) return 'no rule'
    return rules.map(([field, said]) => `${field} ${how(said)}`).join(', ')
  },
})
