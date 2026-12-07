import type { ReactNode } from 'react'
import { objectGrants, schemaGrants } from '../kinds/grants.ts'
import type { Kind, Place } from '../kinds/kind.ts'
import { KindTable } from '../kinds/KindTable.tsx'
import { routines, sequences, types, views } from '../kinds/objects.ts'
import { tables } from '../kinds/tables.ts'
import { triggers } from '../kinds/triggers.ts'
import type { Signed } from '../session/session.ts'

/**
 * One of the things a schema holds: what the pane lists under the schema, and what the
 * page draws when it is open. The pane counts what the kind itself reads of the schema,
 * so the two can never say different things.
 */
export interface SchemaPart {
  /** What the address names it by: `?tab=`. */
  value: string
  label: string
  /** The rows the kind reads of the schema. */
  read(signed: Signed, where: Place): Promise<unknown[]>
  /** The list the page draws when the part is open, and what may be done on that page beside it. */
  draw(where: Place, beside?: ReactNode): ReactNode
}

const part = <Row, Form extends object>(
  value: string,
  label: string,
  kind: Kind<Row, Form>
): SchemaPart => ({
  value,
  label,
  read: (signed, where) => kind.read(signed.db, where, signed),
  draw: (where, beside) => <KindTable kind={kind} where={where} fill quiet beside={beside} />,
})

/** What a schema holds, in the order the pane lists it: what it is made of, then who may reach it. */
export const schemaParts: readonly SchemaPart[] = [
  part('tables', 'Tables', tables),
  part('types', 'Types', types),
  part('views', 'Views', views),
  part('routines', 'Routines', routines),
  part('sequences', 'Sequences', sequences),
  part('triggers', 'Triggers', triggers),
  part('privileges', 'Privileges', schemaGrants),
  part('grants', 'Other grants', objectGrants),
]

/** The part the address names; an address that names none opens on the first. */
export const partOf = (tab?: string) => schemaParts.find((p) => p.value === tab) ?? schemaParts[0]!
