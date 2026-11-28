import type { ReactElement } from 'react'

/**
 * A kind of thing PostgreSQL holds beside rows: a column, a constraint, a row policy, a
 * grant, a role. Every kind is the same four answers — what its rows are, what its form
 * asks, and the statements a change is — so every page that lists one is the same surface,
 * and every change goes through the same one.
 */
declare const made: unique symbol
const defined = new WeakSet<object>()

export interface Kind<Row = unknown, Where = unknown, Form = unknown> {
  readonly [made]: 'kind'
  /** The name its rows are asked for by. */
  readonly name: string
  /** One of them, in words: "column", "row policy". */
  readonly noun: string
  /** The heading its table stands under, and the note beneath it. */
  readonly title: string
  readonly note: string
  /** What is said where there are none. */
  readonly empty: string
  /** The rows of the kind, as PostgreSQL answers for the reader. */
  read(db: unknown, where: Where): Promise<Row[]>
  /** What tells one row from another. */
  key(row: Row): string
  /** The inputs of its form, as the surface draws them. */
  inputs(props: { where: Where; row?: Row }): ReactElement | null
  /** The statements a change is. Throwing says why there are none yet. */
  create?(form: Form, where: Where): string[]
  update?(form: Form, where: Where, row: Row): string[]
  remove?(row: Row, where: Where): string[]
}

/** A kind of thing PostgreSQL holds: described once, drawn by the one surface. */
export function defineKind<Row = unknown, Where = unknown, Form = unknown>(
  spec: Omit<Kind<Row, Where, Form>, typeof made>
): Kind<Row, Where, Form> {
  const kind = Object.freeze({ ...spec }) as Kind<Row, Where, Form>
  defined.add(kind)
  return kind
}

/** What the shell asks before it draws: a kind cast into the type is refused here. */
export function assertDefined(kind: Kind): void {
  if (!defined.has(kind)) throw new Error(`${kind.name}: not made by defineKind()`)
}
