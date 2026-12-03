/**
 * How a row of either backend is read: the lists as JSON text or as JSON, and the booleans
 * as PostgreSQL and SQLite write them.
 */

/** A boolean, as PostgreSQL and SQLite write it. */
export const flag = (value: unknown) =>
  value === true || value === 1 || value === '1' || value === 't'

/** A list of strings, as JSON text or as a list. */
export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value : JSON.parse(`${value || '[]'}`)
