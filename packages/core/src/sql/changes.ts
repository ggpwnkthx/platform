/**
 * Every change to the model is one shape: where the thing is, what the form holds, and the
 * row it was before. A kind says nothing else — its form asks for a draft, and the draft
 * says what PostgreSQL is told.
 */
export interface Where {
  /** The schema the thing is in. */
  schema: string
  /** The table it is of, where it is of one. */
  table?: string
  /** Its own name, where it has one. */
  name?: string
}

export * from './column-change.ts'
export * from './column-draft.ts'
