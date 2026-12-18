import { type Db, read } from '../db.ts'

/**
 * The tenants a deployment's rows are held apart in, as the caller may see them: the ones
 * whose group they are a member of, and the sub-tenants of those. An operator sees them all.
 * What a tenant holds is the site's own, in the site's schemas, where each table asks
 * `platform.reader_tenants()` whose rows it holds.
 */

/** A tenant, as the reader may see it. */
export interface TenantInfo {
  id: string
  title: string
  /** The group role whose members belong to the tenant. */
  role: string
  /** The tenant above this one: a parent sees its sub-tenants. */
  parent_id: string | null
  notes: string | null
  created_by: string
  version: number
}

/** A tenant under the tenants above it, as far as the reader's sight reaches. */
export interface TenantPath {
  id: string
  title: string
  path: string
}

/** A membership of a tenant's group, as PostgreSQL keeps it. */
export interface TenantMember {
  tenant: string
  group_role: string
  member: string
  admin_option: boolean
}

export const tenants = (db: Db) =>
  read<TenantInfo>(
    db,
    `SELECT id, title, role::text AS role, parent_id, notes, created_by, version
       FROM platform.tenants ORDER BY title`
  )

export const tenantPaths = (db: Db) =>
  read<TenantPath>(db, 'SELECT * FROM platform.tenant_paths ORDER BY path')

export const tenantMembers = (db: Db) =>
  read<TenantMember>(db, 'SELECT * FROM platform.tenant_members ORDER BY tenant, member')
