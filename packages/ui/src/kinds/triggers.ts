import {
  dropOf,
  triggerEvents,
  type TriggerInfo,
  triggerStatement,
  triggerTimings,
} from '@platform/core'
import { choice, fields, flag, type Kind, ownsTable, word, words, yes } from './kind.ts'

type TriggerForm = {
  name: string
  timing: string
  events: string[]
  row: boolean
  function: string
  when?: string
}

/** The triggers of a table, or of the schema: what runs when a row is written. */
export const triggers: Kind<TriggerInfo, TriggerForm> = {
  noun: 'trigger',
  title: 'Triggers',
  note: 'What runs when a row is written. The platform’s own write the stamps and the history.',
  read: async (_db, where, signed) =>
    signed.catalog.triggers.filter(
      (t) => t.schema === where.schema && (!where.table || t.table === where.table)
    ),
  key: (row) => `${row.table}.${row.name}`,
  columns: [
    { key: 'name', title: 'Trigger' },
    { key: 'table', title: 'Table' },
    { key: 'function', title: 'Function' },
    { key: 'enabled', title: 'Enabled', render: (row) => yes(row.enabled) },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        name: word('Name'),
        timing: choice('When', triggerTimings),
        events: words('On', triggerEvents),
        row: flag('For each row'),
        function: choice(
          'Function',
          signed.catalog.routines.filter((r) => r.returns === 'trigger').map((r) => r.signature)
        ),
        when: word('Only when, in SQL'),
      },
      ['name', 'timing', 'events', 'function']
    ),
  }),
  draft: () => ({ name: '', timing: 'BEFORE', events: ['UPDATE'], row: true, function: '' }),
  create: (form, where) => [
    triggerStatement({
      schema: where.schema!,
      table: where.table!,
      ...form,
      timing: form.timing as 'BEFORE',
    }),
  ],
  remove: (row) => [
    dropOf({ kind: 'trigger', schema: row.schema, table: row.table, name: row.name }),
  ],
  may: { create: ownsTable, remove: (row) => !row.name.startsWith('platform_') },
}
