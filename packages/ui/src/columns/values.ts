/** How values are said: as text, as numbers, and as a moment to the minute. */
export const textOf = (value: unknown): string =>
  value === null || value === undefined
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)
export const numberOf = (value: unknown): number | null =>
  value === null || value === '' || Number.isNaN(Number(value)) ? null : Number(value)
export const grouped = (value: unknown) => {
  const n = numberOf(value)
  return n === null
    ? textOf(value)
    : new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 }).format(n)
}
/** A moment, to the minute. */
export const minute = (value: unknown) =>
  textOf(value).replace(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}).*$/, '$1 $2')
