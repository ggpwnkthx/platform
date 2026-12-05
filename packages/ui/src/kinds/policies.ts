import {
  dropPolicyStatement,
  policies as readPolicies,
  type PolicyInfo,
  policyCommands,
  policyStatement,
  tableOf,
} from '@platform/core'
import { choice, fields, flag, type Kind, type Place, roleNames, word, words } from './kind.ts'

type PolicyForm = {
  name: string
  command: string
  permissive: boolean
  roles: string[]
  using: string
  check: string
}

/** The row policies of a table: the rules that hold its rows to the reader. */
export const policies: Kind<PolicyInfo, PolicyForm> = {
  noun: 'policy',
  title: 'Row policies',
  note: 'The rules that hold a table’s rows to the reader. PostgreSQL judges each expression.',
  read: (db, where) => readPolicies(db, where.schema!, where.table!),
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Policy' },
    { key: 'command', title: 'Command' },
    { key: 'roles', title: 'Roles', render: (row) => row.roles.join(', ') },
    { key: 'using', title: 'USING' },
    { key: 'check', title: 'WITH CHECK' },
    { key: 'applies', title: 'Holds you', render: (row) => (row.applies ? 'yes' : '') },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        name: word('Name'),
        command: choice('Command', policyCommands),
        permissive: flag('Permissive (any one permissive policy lets a row through)'),
        roles: words('Roles (none: everyone)', roleNames(signed)),
        using: word('USING: which rows it shows, in SQL'),
        check: word('WITH CHECK: which rows may be written, in SQL'),
      },
      ['name', 'command']
    ),
    uiSchema: { using: { 'ui:widget': 'textarea' }, check: { 'ui:widget': 'textarea' } },
  }),
  draft: (_where, row) => ({
    name: row?.name ?? '',
    command: row?.command ?? 'ALL',
    permissive: (row?.permissive ?? 'PERMISSIVE') === 'PERMISSIVE',
    roles: (row?.roles ?? []).filter((r) => r !== 'public'),
    using: row?.using ?? '',
    check: row?.check ?? '',
  }),
  create: (form, where) => [policyOf(form, where)],
  change: (form, row, where) => [
    dropPolicyStatement(where.schema!, where.table!, row.name),
    policyOf(form, where),
  ],
  remove: (row, where) => [dropPolicyStatement(where.schema!, where.table!, row.name)],
  may: {
    create: (where, signed) =>
      !!tableOf(signed.catalog, where.schema ?? '', where.table ?? '')?.can_alter,
    change: () => true,
    remove: () => true,
  },
}

const policyOf = (form: PolicyForm, where: Place) =>
  policyStatement({
    schema: where.schema!,
    table: where.table!,
    name: form.name,
    permissive: form.permissive !== false,
    command: form.command as 'ALL',
    roles: form.roles ?? [],
    using: form.using ?? '',
    check: form.check ?? '',
  })
