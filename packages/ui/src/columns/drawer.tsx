import { createContext, useContext } from 'react'

/**
 * The row a row points at: where it is, and which row of it. A relation is met where the
 * row is, so the row it points at opens in a drawer over the page.
 */
export interface Related {
  schema: string
  table: string
  id: string
}

/** The drawer of a related row, and the hand that opens it. */
export const RelatedContext = createContext<(row: Related) => void>(() => undefined)

/** How a related row is opened: the drawer over the page. */
export const useRelated = () => useContext(RelatedContext)

/**
 * The rows a page's rows are linked to, under the row's own id: the grid says the names
 * of the rows a row is linked to, as it did before the remake.
 */
export interface Linked {
  /** The rows each row is linked to, under the row's own id. */
  rows: Record<string, { id: string; label: string }[]>
}

export const LinkedContext = createContext<Linked>({ rows: {} })

/** The rows a row is linked to, as the page read them. */
export const useLinked = () => useContext(LinkedContext)
