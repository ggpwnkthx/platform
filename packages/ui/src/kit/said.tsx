/** @jsxImportSource react */
import { describe, sqlState } from '@platform/core'
import type { ReactNode } from 'react'

/** What the studio says one way everywhere: a statement, a refusal, an empty place. */
export { type Standing, Statement } from './Statement.tsx'

/** What to do about the refusals people meet most, in one line, under PostgreSQL's own. */
function nextStep(code?: string): string | null {
  if (!code) return null
  if (code === '42501')
    return 'Your role lacks the privilege this needs. The owner of the object can GRANT it, under Definition and privileges, then Privileges.'
  if (code === '23505')
    return 'Another row already holds this value, and a UNIQUE constraint forbids a duplicate. Update this row or that one.'
  if (code === '23503')
    return 'It points at a row that does not exist, or another row still points at this one.'
  if (code === '23502') return 'A required column is empty. Fill it in, then save again.'
  if (code === '23514') return 'A value violates a CHECK constraint of the table.'
  if (code === '22P02' || code === '22007' || code === '22008')
    return 'A value is not in the form its column expects: a number, a date, an identifier.'
  if (code === '40001' || code === '40P01')
    return 'Someone else changed the same thing at the same moment. Try again.'
  if (code === '42P01' || code === '42703')
    return 'Something it names does not exist, or your role may not see it.'
  if (code === '42601') return 'PostgreSQL could not read the SQL. Look near the word it points at.'
  if (code === '01006' || code === '01007')
    return 'Nothing changed: the role already held, or never held, what was asked.'
  return null
}

/** What PostgreSQL refused, in its own words, with its SQLSTATE. The one way a refusal is shown. */
export function Refusal({ error }: { error: unknown }) {
  if (!error) return null
  const said = describe(error)
  const step = nextStep(sqlState(error))
  return (
    <div className="kit-refusal" data-refusal role="alert">
      <strong>{said.title}</strong>
      {said.detail ? <div>{said.detail}</div> : null}
      {step ? <div data-next-step>{step}</div> : null}
    </div>
  )
}

/** Nothing here, and why. The one way an empty place is shown. */
export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="kit-empty" data-empty>
    {children}
  </p>
)
