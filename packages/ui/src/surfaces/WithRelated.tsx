import { type ReactNode, useState } from 'react'
import { RelatedContext, type Related } from '../columns/drawer.tsx'
import { RelatedRow } from './RelatedRow.tsx'

/**
 * The page, with the drawer of a related row over it: a row pointed at is met where the
 * row that points at it is, and the drawer closes when the reader is done with it.
 */
export function WithRelated(props: { children: ReactNode }) {
  const [related, setRelated] = useState<Related | null>(null)
  return (
    <RelatedContext.Provider value={setRelated}>
      {props.children}
      {related ? (
        <RelatedRow
          schema={related.schema}
          table={related.table}
          id={related.id}
          onClose={() => setRelated(null)}
        />
      ) : null}
    </RelatedContext.Provider>
  )
}
