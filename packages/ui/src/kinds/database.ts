import {
  createExtensionStatement,
  dropExtensionStatement,
  endSessionStatement,
  type ExtensionInfo,
  extensions as readExtensions,
  maintenanceStatement,
  type SessionInfo,
  sessions as readSessions,
  type TableStatsInfo,
  tableStats as readTableStats,
  updateExtensionStatement,
} from '@platform/core'
import { choice, fields, type Kind, word } from './kind.ts'

/** The extensions the server offers, and the ones installed. */
export const extensions: Kind<ExtensionInfo, { name: string; schema: string }> = {
  noun: 'extension',
  title: 'Extensions',
  note: 'What the server offers. Installing one is PostgreSQL’s to allow.',
  read: (db) => readExtensions(db),
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Extension' },
    { key: 'installed', title: 'Installed' },
    { key: 'available', title: 'Offered' },
    { key: 'comment', title: 'What it is' },
  ],
  form: (_where, signed) => ({
    schema: fields(
      {
        name: word('Name'),
        schema: choice(
          'Into schema',
          signed.catalog.schemas.map((s) => s.name)
        ),
      },
      ['name']
    ),
  }),
  draft: () => ({ name: '', schema: '' }),
  create: (form) => [createExtensionStatement(form.name, form.schema || null)],
  change: (_form, row) => [
    row.installed ? updateExtensionStatement(row.name) : createExtensionStatement(row.name),
  ],
  remove: (row) => [dropExtensionStatement(row.name)],
  may: {
    change: (row) => !row.installed || row.installed !== row.available,
    remove: (row) => !!row.installed,
  },
}

/** Who is connected to the database, and what they run. */
export const sessions: Kind<SessionInfo> = {
  noun: 'session',
  title: 'Sessions',
  note: 'Who is connected, and what they run: as much as PostgreSQL shows you.',
  read: (db) => readSessions(db),
  key: (row) => String(row.pid),
  columns: [
    { key: 'pid', title: 'Process' },
    { key: 'role', title: 'Role' },
    { key: 'state', title: 'State' },
    { key: 'since', title: 'Since' },
    { key: 'query', title: 'Statement' },
  ],
  remove: (row) => [endSessionStatement(row.pid)],
  may: { remove: (row) => !row.this_one },
  model: false,
}

/** The tables of the database by size, and the upkeep each may be given. */
export const tableSizes: Kind<TableStatsInfo, { work: string }> = {
  noun: 'table',
  title: 'Tables by size',
  note: 'VACUUM, ANALYZE and REINDEX, where you own the table or hold MAINTAIN.',
  read: (db) => readTableStats(db),
  key: (row) => `${row.schema}.${row.name}`,
  columns: [
    { key: 'name', title: 'Table', render: (row) => `${row.schema}.${row.name}` },
    { key: 'size', title: 'Size' },
    { key: 'live_rows', title: 'Rows' },
    { key: 'dead_rows', title: 'Dead rows' },
    { key: 'vacuumed', title: 'Vacuumed' },
  ],
  form: () => ({
    schema: fields({ work: choice('Upkeep', ['VACUUM', 'ANALYZE', 'REINDEX']) }, ['work']),
  }),
  draft: () => ({ work: 'ANALYZE' }),
  change: (form, row) => [
    { sql: maintenanceStatement(form.work as 'VACUUM', row.schema, row.name), alone: true },
  ],
  may: { change: (row) => row.can_maintain },
  model: false,
}
