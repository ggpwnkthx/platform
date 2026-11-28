import type { Db, Where } from '@platform/core'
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
  columns: [
    { source: 'for_role', label: 'Role' },
    { source: 'objects', label: 'Objects' },
    { source: 'grantee', label: 'Grantee' },
    { source: 'privilege', label: 'Privilege' },
  ],
  fields: [],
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
  columns: [
    { source: 'name', label: 'Object' },
    { source: 'objects', label: 'Kind' },
    { source: 'grantee', label: 'Grantee' },
    { source: 'privilege', label: 'Privilege' },
  ],
  fields: [],
}
