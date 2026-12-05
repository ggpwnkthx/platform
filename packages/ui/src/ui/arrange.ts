/**
 * How a grid's columns are arranged: their order, their widths, and which of them are
 * hidden or stay put. A table's rows and rows already read are arranged alike, so the
 * arrangement and the two ways it changes are held once, here.
 */
export interface Arranged {
  column: string
  width?: number
  hidden?: boolean
  frozen?: boolean
}

/** The arrangement with one column given the width it was dragged to. */
export const resized = (arranged: Arranged[], column: string, width: number): Arranged[] =>
  arranged.map((a) => (a.column === column ? { ...a, width: Math.round(width) } : a))

/**
 * The arrangement with one column dragged to where another stands. A column that is not
 * there leaves the arrangement as it is: the same one, not a copy.
 */
export function reordered(arranged: Arranged[], from: string, to: string): Arranged[] {
  const a = arranged.findIndex((x) => x.column === from)
  const b = arranged.findIndex((x) => x.column === to)
  if (a < 0 || b < 0) return arranged
  const next = [...arranged]
  next.splice(b, 0, ...next.splice(a, 1))
  return next
}
