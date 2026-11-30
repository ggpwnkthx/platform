import {
  createExtensionStatement,
  dropExtensionStatement,
  dropOf,
  dropRoutineStatement,
  endSessionStatement,
  type ExtensionInfo,
  extensions as readExtensions,
  maintenanceStatement,
  refreshViewStatement,
  type RoutineInfo,
  routineKinds,
  routineStatement,
  type SequenceInfo,
  type SessionInfo,
  sequenceStatement,
  sessions as readSessions,
  type TableStatsInfo,
  tableStats as readTableStats,
  type TypeInfo,
  type TypeKind,
  typeKinds,
  typeStatement,
  updateExtensionStatement,
  type ViewInfo,
  viewStatement,
  volatilities,
} from '@platform/core'
import type { Signed } from '../session/session.ts'
import { choice, fields, flag, type Kind, type Place, word, words } from './kind.ts'

const ownsSchema = (where: Place, signed: Signed) =>
  !!signed.catalog.schemas.find((s) => s.name === where.schema)?.can_create
const inSchema = <T extends { schema: string }>(rows: T[], where: Place) =>
  rows.filter((r) => r.schema === where.schema)
const area = { 'ui:widget': 'textarea', 'ui:options': { rows: 8 } }

export const types: Kind<
  TypeInfo,
  { name: string; kind: string; values: string[]; base: string; check: string; columns: string }
> = {
  noun: 'type',
  title: 'Types',
  note: 'The schema’s own types: an enum’s words, a domain’s rule, a composite’s columns.',
  read: async (_db, where, signed) => inSchema(signed.catalog.types, where),
  key: (row) => row.name,
  columns: [
    { key: 'bare', title: 'Type' },
    { key: 'kind', title: 'Kind' },
    { key: 'label', title: 'Definition' },
  ],
  form: () => ({
    schema: fields(
      {
        name: word('Name'),
        kind: choice('Kind', typeKinds),
        values: words('An enum’s words'),
        base: word('A domain’s or a range’s type'),
        check: word('A domain’s check, about VALUE'),
        columns: word('A composite’s columns: street text, city text'),
      },
      ['name', 'kind']
    ),
  }),
  draft: () => ({ name: '', kind: 'enum', values: [], base: '', check: '', columns: '' }),
  create: (form, where) => [
    typeStatement({ ...form, schema: where.schema!, kind: form.kind as TypeKind }),
  ],
  remove: (row) => [dropOf({ kind: row.kind === 'domain' ? 'domain' : 'type', name: row.name })],
  may: { create: ownsSchema },
}

export const views: Kind<
  ViewInfo,
  { name: string; query: string; materialized: boolean; securityInvoker: boolean }
> = {
  noun: 'view',
  title: 'Views',
  note: 'A query with a name. Made with security_invoker, it reads as the reader.',
  read: async (_db, where, signed) => inSchema(signed.catalog.views, where),
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'View' },
    { key: 'kind', title: 'Kind' },
    {
      key: 'security_invoker',
      title: 'As the reader',
      render: (row) => (row.security_invoker ? 'yes' : ''),
    },
  ],
  form: (_where, _signed, row) => ({
    schema: fields(
      {
        ...(row ? {} : { name: word('Name') }),
        query: word('The query'),
        ...(row ? {} : { materialized: flag('Materialized (kept, refreshed by hand)') }),
        securityInvoker: flag('Reads as the reader (security_invoker)'),
      },
      ['query']
    ),
    uiSchema: { query: area },
  }),
  draft: (_where, row) => ({
    name: row?.name ?? '',
    query: row?.definition ?? 'SELECT ',
    materialized: row?.kind === 'materialized view',
    securityInvoker: row?.security_invoker ?? true,
  }),
  create: (form, where) => [viewStatement({ schema: where.schema!, ...form })],
  change: (form, row, where) =>
    row.kind === 'materialized view'
      ? [refreshViewStatement(where.schema!, row.name)]
      : [viewStatement({ schema: where.schema!, ...form, name: row.name, replace: true })],
  remove: (row) => [
    dropOf({
      kind: row.kind === 'materialized view' ? 'materialized view' : 'view',
      schema: row.schema,
      name: row.name,
    }),
  ],
  may: { create: ownsSchema },
}

type RoutineForm = {
  name: string
  kind: string
  arguments: string
  returns: string
  language: string
  body: string
  volatility: string
  securityDefiner: boolean
}
export const routines: Kind<RoutineInfo, RoutineForm> = {
  noun: 'routine',
  title: 'Routines',
  note: 'Functions and procedures. A trigger’s function is one.',
  read: async (_db, where, signed) => inSchema(signed.catalog.routines, where),
  key: (row) => row.signature,
  columns: [
    { key: 'signature', title: 'Routine' },
    { key: 'returns', title: 'Returns' },
    { key: 'language', title: 'Language' },
    {
      key: 'can_execute',
      title: 'You may run it',
      render: (row) => (row.can_execute ? 'yes' : ''),
    },
  ],
  form: () => ({
    schema: fields(
      {
        name: word('Name'),
        kind: choice('Kind', routineKinds),
        arguments: word('Arguments: a integer, b text'),
        returns: word('Returns'),
        language: choice('Language', ['sql', 'plpgsql']),
        volatility: choice('Volatility', volatilities),
        securityDefiner: flag('Runs with its owner’s rights'),
        body: word('Body'),
      },
      ['name', 'kind', 'language', 'body']
    ),
    uiSchema: { body: area },
  }),
  draft: (_where, row) => ({
    name: row?.name ?? '',
    kind: row?.kind === 'p' ? 'procedure' : 'function',
    arguments: row?.arguments ?? '',
    returns: row?.returns ?? 'void',
    language: row?.language ?? 'sql',
    body: row?.body ?? '',
    volatility: 'volatile',
    securityDefiner: false,
  }),
  create: (form, where) => [
    routineStatement({
      ...form,
      schema: where.schema!,
      kind: form.kind as 'function',
      volatility: form.volatility as 'volatile',
    }),
  ],
  change: (form, _row, where) => [
    routineStatement({
      ...form,
      schema: where.schema!,
      kind: form.kind as 'function',
      volatility: form.volatility as 'volatile',
      replace: true,
    }),
  ],
  remove: (row) => [
    dropRoutineStatement(row.signature, row.kind === 'p' ? 'procedure' : 'function'),
  ],
  may: { create: ownsSchema, change: (row) => row.can_alter, remove: (row) => row.can_alter },
}

export const sequences: Kind<SequenceInfo, { name: string; start?: number; increment?: number }> = {
  noun: 'sequence',
  title: 'Sequences',
  note: 'Counters PostgreSQL keeps: an identity column’s, or one of their own.',
  read: async (_db, where, signed) => inSchema(signed.catalog.sequences, where),
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Sequence' },
    { key: 'type', title: 'Type' },
    { key: 'start', title: 'Starts at' },
    { key: 'increment', title: 'Step' },
  ],
  form: () => ({
    schema: fields(
      {
        name: word('Name'),
        start: { type: 'integer', title: 'Starts at' },
        increment: { type: 'integer', title: 'Step' },
      },
      ['name']
    ),
  }),
  draft: () => ({ name: '' }),
  create: (form, where) => [sequenceStatement({ schema: where.schema!, ...form })],
  remove: (row) => [dropOf({ kind: 'sequence', schema: row.schema, name: row.name })],
  may: { create: ownsSchema, remove: (row) => row.can_alter },
}

// -------------------------------------------------------------------------------- database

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
