import type { Kind } from './catalog/labels.ts'
import type { Operator } from './rows/query.ts'

/**
 * What a site says of a type the platform does not know: a type an extension brings, as
 * PostGIS brings `geometry`. The interface treats its values as one of its own kinds, reads
 * them as a type it does know, and offers only the conditions that make sense of them. A
 * written value is given to PostgreSQL as it is, and the type's own input reads it.
 */
export interface SiteType {
  /** How the interface treats its values: `json` draws them with the JSON editor. */
  kind?: Kind
  /**
   * The type its values are read as, by a cast PostgreSQL has: `jsonb` reads a geometry
   * as GeoJSON. Named as the catalog names a type, and qualified where it is not on the
   * search path.
   */
  read?: string
  /** The conditions a filter offers on it. */
  operators?: readonly Operator[]
}

let registered: Record<string, SiteType> = {}

/** A site's own types, by name: `geometry`, `public.geometry`. */
export const registerTypes = (types: Record<string, SiteType>) => {
  registered = { ...registered, ...types }
}

/**
 * The site's word on a column's type, as the catalog writes it — `geometry(MultiPolygon,4326)`
 * is a `geometry`, and so is `public.geometry`. A list of them is not one of them.
 */
export function siteType(type: string): SiteType | undefined {
  if (type.endsWith('[]')) return undefined
  const named = type.replace(/\(.*\)$/, '').replace(/"/g, '')
  return registered[named] ?? registered[named.split('.').pop()!]
}
