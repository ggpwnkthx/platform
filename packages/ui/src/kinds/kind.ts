import { type Catalog, type Db, tableOf } from '@platform/core'
import type { ToOptions } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { Statements } from '../change/change.ts'
import type { Schema, UiSchema } from '../form/Form.tsx'
import type { Signed } from '../session/session.ts'

/** Where a kind's rows are read: a schema, a table of it, a role, or the database. */
export interface Place {
  schema?: string
  table?: string
  role?: string
}

/**
 * Everything PostgreSQL holds beside rows — a column, a policy, a grant, a role — is a
 * kind: how its rows are read, how they are listed, what its form asks, and the statements
 * a change of it is. One table and one form draw every kind, so every kind looks alike.
 */
export interface Kind<Row, Form extends object = Record<string, unknown>> {
  /** What one of them is called: "policy". */
  noun: string
  /** What the list of them is called: "Row policies". */
  title: string
  note?: ReactNode
  read(db: Db, where: Place, signed: Signed): Promise<Row[]>
  key(row: Row): string
  columns: { key: string; title: string; render?: (row: Row) => ReactNode }[]
  /** The page one of them has, if it has one: its row in the table goes there. */
  open?(row: Row): ToOptions
  /** The form that makes one or changes one. */
  form?(where: Place, signed: Signed, row?: Row): { schema: Schema; uiSchema?: UiSchema }
  /** What the form holds before the reader writes in it. */
  draft?(where: Place, row?: Row): Form
  create?(form: Form, where: Place, signed: Signed): Statements
  change?(form: Form, row: Row, where: Place, signed: Signed): Statements
  remove?(row: Row, where: Place): Statements
  /** What PostgreSQL says the reader may do: the interface offers nothing more. */
  may?: {
    create?(where: Place, signed: Signed): boolean
    change?(row: Row, signed: Signed): boolean
    remove?(row: Row, signed: Signed): boolean
  }
  /** Whether a change reads the catalog again. Most kinds are the model, so most do. */
  model?: boolean
}

/** The schema of a form whose fields are all words, from a list of them. */
export const fields = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: 'object',
  properties,
  required,
})
/** One word: a name, or anything else the reader writes as text. */
export const word = (title: string, extra: Partial<Schema> = {}): Schema => ({
  type: 'string',
  title,
  ...extra,
})
/** One of a list of words: what the form offers, and PostgreSQL is asked for. */
export const choice = (
  title: string,
  values: readonly string[],
  extra: Partial<Schema> = {}
): Schema => ({
  type: 'string',
  title,
  enum: [...values],
  ...extra,
})
/** A yes or a no. */
export const flag = (title: string, extra: Partial<Schema> = {}): Schema => ({
  type: 'boolean',
  title,
  ...extra,
})
/** A list of words, each of them once: of the values given, or of any. */
export const words = (title: string, values?: readonly string[]): Schema => ({
  type: 'array',
  title,
  uniqueItems: true,
  items: values ? { type: 'string', enum: [...values] } : { type: 'string' },
})

// What the kinds that name roles, tables and rights hold in common.

/** The roles a grant or a policy may name: everyone, and every role the catalog holds. */
export const roleNames = (signed: Signed) => ['PUBLIC', ...signed.catalog.roles.map((r) => r.name)]

/** Whether the reader may change the table a kind is of, as PostgreSQL says. */
export const ownsTable = (where: Place, signed: Signed) =>
  !!tableOf(signed.catalog, where.schema ?? '', where.table ?? '')?.can_alter

/** The tables of a schema, by name: what a key may point at. */
export const tableChoices = (catalog: Catalog, schema: string) =>
  catalog.tables.filter((t) => t.schema === schema).map((t) => t.name)

/** What a boolean says in a table of rows. */
export const yes = (value: boolean) => (value ? 'yes' : '')
