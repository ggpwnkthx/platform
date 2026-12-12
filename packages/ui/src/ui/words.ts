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

/**
 * A number as it is read: the digits it holds, with its thousands gathered. Nothing of the
 * number is changed — what it has after the point it keeps — and a number too long to be
 * read exactly as one is left as it is.
 */
export function grouped(value: unknown): string {
  const text = wordsOf(value)
  const parts = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text)
  if (!parts || parts[2]!.length > 15) return text
  const decimals = parts[3]?.length ?? 0
  return Number(text).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}
