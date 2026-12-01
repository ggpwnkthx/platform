import { registerRenderers } from '@platform/ui/renderers'
import { registerTypes, registerWidgets, targetPicker } from '@platform/ui/site'
import { shape } from './shape.tsx'

/**
 * The campaigns' own renderers and widgets. A column's metadata names a renderer by name,
 * and the interface asks for it by name: a name it has no renderer for is drawn as it
 * always was.
 *
 * The module is imported for its side effects — the site plugin of `@platform/ui/vite`
 * imports the file the site's `platform.json` names — so this is where a site says what
 * its own columns look like and how its own rows are chosen.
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

/**
 * PostGIS's geometry, read as GeoJSON: the interface edits it as JSON, PostgreSQL reads the
 * GeoJSON written back, and a filter asks only whether there is one. Its text is not words.
 */
registerTypes({
  geometry: { kind: 'json', read: 'jsonb', operators: ['is_null', 'not_null'] },
})

registerRenderers({
  /** A place's boundary: a thumbnail in a list, a drawing and its GeoJSON in a row. */
  shape,
  /** An audience's rule, as the audience team reads it: "visit_count is at least 2". */
  rule: ({ value }) => {
    if (value === null || value === undefined) return 'no rule'
    if (typeof value !== 'object' || Array.isArray(value)) return String(value)
    const rules = Object.entries(value as Record<string, unknown>)
    if (!rules.length) return 'no rule'
    return rules.map(([field, said]) => `${field} ${how(said)}`).join(', ')
  },
})

registerWidgets({
  /**
   * The many-to-many relations of the campaigns: a picker that browses the rows it
   * offers, looks in every column the reader may search, and tells two rows apart that
   * are named alike — the tenants of a contract are told by the group they belong to.
   */
  links: targetPicker({
    columns: (table) => (table.table === 'tenants' ? ['role'] : []),
  }),
})
