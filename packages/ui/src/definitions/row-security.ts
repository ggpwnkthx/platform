import { forceRowSecurityStatement, rowSecurityStatement } from '@platform/core'
import type { Kind } from './kinds.ts'

/** A table's row security: on, off, and whether the owner is held to it as well. */
export interface RowSecurityRow {
  rls: boolean
  force_rls: boolean
}

export const rowSecurity: Kind<RowSecurityRow> = {
  name: 'row security',
  noun: 'row security',
  title: 'Row security',
  note: 'With ROW LEVEL SECURITY enabled, a role reaches only the rows a policy allows: table privileges alone return none. A table’s owner is exempt from it unless it is forced.',
  empty: '',
  async read(_db, where, ctx) {
    const table = ctx.catalog.tables.find(
      (one) => one.schema === where.schema && one.name === where.table
    )
    return table ? [{ rls: table.rls, force_rls: table.force_rls }] : []
  },
  key: () => 'of this table',
  columns: [
    { source: 'rls', label: 'Row security' },
    { source: 'force_rls', label: 'The owner is held to it' },
  ],
  fields: [
    { name: 'rls', label: 'Enabled', kind: 'boolean' },
    { name: 'force_rls', label: 'The owner is held to it as well', kind: 'boolean' },
  ],
  defaults: (_where, row) => ({
    rls: row?.rls ?? false,
    force_rls: row?.force_rls ?? false,
  }),
  may: (where, ctx) =>
    !!ctx.catalog.tables.find(
      (table) => table.schema === where.schema && table.name === where.table
    )?.can_alter,
  update: (form, where, row) => {
    const out: string[] = []
    if (!!form.rls !== row.rls)
      out.push(rowSecurityStatement(where.schema, where.table ?? '', !!form.rls))
    if (!!form.force_rls !== row.force_rls)
      out.push(forceRowSecurityStatement(where.schema, where.table ?? '', !!form.force_rls))
    return out
  },
}
