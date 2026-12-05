import {
  commentTableStatement,
  createTableStatements,
  dropTableStatement,
  keepVersionsStatement,
  ownerOf,
  renameTableStatement,
  type TableInfo,
} from '@platform/core'
import type { Signed } from '../session/session.ts'
import { choice, fields, flag, type Kind, type Place, word } from './kind.ts'

const ownsSchema = (where: Place, signed: Signed) =>
  !!signed.catalog.schemas.find((s) => s.name === where.schema)?.can_alter

/** The tables of a schema: made, renamed, noted, given an owner, and kept in versions. */
export const tables: Kind<
  TableInfo,
  { name: string; note: string; owner: string; versions: boolean }
> = {
  noun: 'table',
  title: 'Tables',
  note: 'A new table is made with an id, its stamps, row security on, and the versions of its rows kept.',
  read: async (_db, where, signed) =>
    signed.catalog.tables.filter((t) => t.schema === where.schema),
  key: (row) => row.name,
  open: (row) => ({
    to: '/admin/schemas/$schema',
    params: { schema: row.schema },
    search: (prev: Record<string, unknown>) => ({ ...prev, table: row.name, part: undefined }),
  }),
  columns: [
    { key: 'name', title: 'Table' },
    { key: 'owner', title: 'Owner' },
    {
      key: 'rls',
      title: 'Row security',
      render: (row) => (row.rls ? (row.force_rls ? 'forced' : 'on') : 'off'),
    },
    {
      key: 'keeps_versions',
      title: 'Versions',
      render: (row) => (row.kind !== 'r' ? '' : row.keeps_versions ? 'kept' : 'not kept'),
    },
    { key: 'comment', title: 'Note' },
  ],
  form: (_where, signed, row) => ({
    schema: fields(
      {
        name: word('Name'),
        note: word('Note'),
        ...(row
          ? {
              owner: choice(
                'Owner',
                signed.catalog.roles.map((r) => r.name)
              ),
            }
          : {}),
        // Versions are kept from the first row of a new table; one made another way can start.
        ...(row?.kind === 'r'
          ? {
              versions: flag('Keep the versions of its rows', {
                readOnly: row.keeps_versions,
                description: row.keeps_versions
                  ? 'Every write keeps the version it ends.'
                  : 'It needs a unique uuid id. Its stamp columns are added if it lacks them.',
              }),
            }
          : {}),
      },
      ['name']
    ),
    uiSchema: { note: { 'ui:widget': 'textarea' } },
  }),
  draft: (_where, row) => ({
    name: row?.name ?? '',
    note: row?.comment ?? '',
    owner: row?.owner ?? '',
    versions: row?.keeps_versions ?? true,
  }),
  create: (form, where) => [
    ...createTableStatements(where.schema!, form.name),
    ...(form.note ? [commentTableStatement(where.schema!, form.name, form.note)] : []),
  ],
  change: (form, row, where) => [
    ...(form.name !== row.name
      ? [renameTableStatement(where.schema!, row.name, form.name, row.kind)]
      : []),
    ...((form.note ?? '') !== (row.comment ?? '')
      ? [commentTableStatement(where.schema!, form.name, form.note ?? '', row.kind)]
      : []),
    ...(form.owner && form.owner !== row.owner
      ? [ownerOf({ kind: 'table', schema: where.schema!, name: form.name }, form.owner)]
      : []),
    ...(form.versions && !row.keeps_versions && row.kind === 'r'
      ? [keepVersionsStatement(where.schema!, form.name)]
      : []),
  ],
  remove: (row, where) => [dropTableStatement(where.schema!, row.name, row.kind)],
  may: { create: ownsSchema, change: (row) => row.can_alter, remove: (row) => row.can_alter },
}
