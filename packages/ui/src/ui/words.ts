/**
 * A value as words: what a cell shows, what a search finds and what a CSV holds. Every
 * grid and card of the interface says a value the one way, so that a value written out
 * and a value searched for are the same words.
 */
export const wordsOf = (value: unknown): string =>
  value === null || value === undefined
    ? ''
    : value instanceof Date
      ? value.toISOString()
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value)
