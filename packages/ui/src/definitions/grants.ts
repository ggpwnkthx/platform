import {
  type Db,
  defaultPrivilegeStatement,
  objectGrantStatement,
  type Where,
} from '@platform/core'
import { choices } from './fields.tsx'
import type { Kind } from './kinds.ts'

/**
 * The privileges that are not on a table: what a role is given on the things made later,
 * and what is granted on the objects that are not tables — sequences, routines, types.
 * PostgreSQL holds both in its own catalog, and the reader sees them as it holds them.
 */

/** A default grant: what a role is given on the things made later. */
export interface DefaultGrantRow {
  for_role: string
  objects: string
  grantee: string
  privilege: string
  grantable: boolean
}

export const defaultGrants: Kind<DefaultGrantRow> = {
  name: 'default grants',
  noun: 'default grant',
  title: 'Default grants',
  note: 'What a role is given on the things made later. PostgreSQL holds these, and the reader sees them as it holds them.',
  empty: 'No role is given anything on the things made later.',
  async read(_db: Db, where: Where, ctx) {
    return ctx.catalog.defaultGrants
      .filter((one) => !where.name || one.for_role === where.name)
      .map((one) => ({
        for_role: one.for_role,
        objects: one.objects,
        grantee: one.grantee,
        privilege: one.privilege,
        grantable: one.grantable,
      }))
  },
  key: (row) => `${row.for_role}.${row.objects}.${row.grantee}.${row.privilege}`,
  // Only a member of the role may say what its new objects start with.
  may: (where, ctx) =>
    ctx.identity.admits.includes(where.name ?? '') || ctx.identity.username === where.name,
  columns: [
    { source: 'for_role', label: 'Role' },
    { source: 'objects', label: 'Objects' },
    { source: 'grantee', label: 'Grantee' },
    { source: 'privilege', label: 'Privilege' },
  ],
  fields: [
    {
      name: 'objects',
      label: 'Objects',
      kind: 'choice',
      choices: choices('TABLES', 'SEQUENCES', 'FUNCTIONS', 'TYPES'),
    },
    { name: 'privilege', label: 'Privilege', kind: 'text' },
    { name: 'grantee', label: 'Grantee', kind: 'text' },
  ],
  defaults: (_where, row) => ({
    objects: row?.objects ?? 'TABLES',
    privilege: row?.privilege ?? 'SELECT',
    grantee: row?.grantee ?? '',
  }),
  create: (form, where) => [
    defaultPrivilegeStatement({
      forRole: where.name ?? '',
      schema: where.schema || null,
      objects: String(form.objects ?? 'TABLES') as 'TABLES',
      privileges: [String(form.privilege ?? 'SELECT')],
      grantee: String(form.grantee ?? ''),
    }),
  ],
  // The difference: what was held is taken away, and what is asked is given.
  update: (form, where, row) => [
    defaultPrivilegeStatement(
      {
        forRole: row.for_role,
        schema: where.schema || null,
        objects: row.objects as 'TABLES',
        privileges: [row.privilege],
        grantee: row.grantee,
      },
      true
    ),
    defaultPrivilegeStatement({
      forRole: row.for_role,
      schema: where.schema || null,
      objects: String(form.objects ?? row.objects) as 'TABLES',
      privileges: [String(form.privilege ?? row.privilege)],
      grantee: String(form.grantee ?? row.grantee),
    }),
  ],
  remove: (row, where) => [
    defaultPrivilegeStatement(
      {
        forRole: row.for_role,
        schema: where.schema || null,
        objects: row.objects as 'TABLES',
        privileges: [row.privilege],
        grantee: row.grantee,
      },
      true
    ),
  ],
}

/** A grant on a thing that is not a table. */
export interface ObjectGrantRow {
  objects: string
  name: string
  grantee: string
  privilege: string
  grantable: boolean
}

export const objectGrants: Kind<ObjectGrantRow> = {
  name: 'object grants',
  noun: 'grant',
  title: 'Object grants',
  note: 'The privileges granted on the things that are not tables. PostgreSQL holds these, and the reader sees them as it holds them.',
  empty: 'Nothing is granted on the things that are not tables.',
  async read(_db: Db, where: Where, ctx) {
    return ctx.catalog.objectGrants
      .filter((one) => one.schema === where.schema)
      .map((one) => ({
        objects: one.objects,
        name: one.name,
        grantee: one.grantee,
        privilege: one.privilege,
        grantable: one.grantable,
      }))
  },
  key: (row) => `${row.objects}.${row.name}.${row.grantee}.${row.privilege}`,
  // Only the owner of the schema may grant on the objects it holds.
  may: (where, ctx) =>
    !!ctx.catalog.schemas.find((schema) => schema.name === where.schema)?.can_alter,
  columns: [
    { source: 'name', label: 'Object' },
    { source: 'objects', label: 'Kind' },
    { source: 'grantee', label: 'Grantee' },
    { source: 'privilege', label: 'Privilege' },
  ],
  fields: [
    {
      name: 'objects',
      label: 'Kind',
      kind: 'choice',
      choices: choices('SEQUENCE', 'FUNCTION', 'PROCEDURE', 'TYPE', 'DOMAIN'),
    },
    { name: 'name', label: 'Object', kind: 'text' },
    { name: 'privilege', label: 'Privilege', kind: 'text' },
    { name: 'grantee', label: 'Grantee', kind: 'text' },
  ],
  defaults: (_where, row) => ({
    objects: row?.objects ?? 'SEQUENCE',
    name: row?.name ?? '',
    privilege: row?.privilege ?? 'USAGE',
    grantee: row?.grantee ?? '',
  }),
  create: (form) => [
    objectGrantStatement({
      objects: String(form.objects ?? 'SEQUENCE') as 'SEQUENCE',
      name: String(form.name ?? ''),
      privileges: [String(form.privilege ?? 'USAGE')],
      grantee: String(form.grantee ?? ''),
    }),
  ],
  // The difference: what was held is taken away, and what is asked is given.
  update: (form, _where, row) => [
    objectGrantStatement(
      {
        objects: row.objects as 'SEQUENCE',
        name: row.name,
        privileges: [row.privilege],
        grantee: row.grantee,
      },
      true
    ),
    objectGrantStatement({
      objects: String(form.objects ?? row.objects) as 'SEQUENCE',
      name: String(form.name ?? row.name),
      privileges: [String(form.privilege ?? row.privilege)],
      grantee: String(form.grantee ?? row.grantee),
    }),
  ],
  remove: (row) => [
    objectGrantStatement(
      {
        objects: row.objects as 'SEQUENCE',
        name: row.name,
        privileges: [row.privilege],
        grantee: row.grantee,
      },
      true
    ),
  ],
}
