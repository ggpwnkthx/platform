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
