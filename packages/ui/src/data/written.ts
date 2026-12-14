import type { TableColumn } from '@platform/core'

/**
 * A value as a statement writes it. A JSON document is written as its text, as the row's
 * form writes it; a document that is already text — pasted into a cell — is written as it is.
 */
export const written = (c: TableColumn | undefined, value: unknown) =>
  c?.kind === 'json' && value !== null && value !== undefined && typeof value !== 'string'
    ? JSON.stringify(value)
    : value

/** What a pasted word means to a column: nothing where it is empty, as the cell it is pasted over. */
export const typed = (c: TableColumn, text: string) =>
  text === '' ? null : c.kind === 'boolean' ? /^(t|true|yes|1)$/i.test(text) : text
