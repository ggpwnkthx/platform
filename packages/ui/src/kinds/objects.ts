import {
  dropOf,
  dropRoutineStatement,
  refreshViewStatement,
  type RoutineInfo,
  routineKinds,
  routineStatement,
  type SequenceInfo,
  sequenceStatement,
  type TypeInfo,
  type TypeKind,
  typeKinds,
  typeStatement,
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

/** The types a schema holds: an enum's words, a domain's rule, a composite's columns. */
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
  remove: (row) => [
    dropOf({
      kind: row.kind === 'domain' ? 'domain' : 'type',
      schema: row.schema,
      name: row.name,
    }),
  ],
  may: { create: ownsSchema },
}

/** The views of a schema: a query with a name, read as the reader where it says so. */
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
/** The routines of a schema: its functions and procedures, a trigger's function among them. */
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

/** The sequences of a schema: the counters PostgreSQL keeps. */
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
