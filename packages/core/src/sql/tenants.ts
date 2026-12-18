/**
 * The statements that make, change and take away a tenant. Nothing is autosaved: making one
 * is a shown INSERT, and changing one is a shown UPDATE under the version the reader saw.
 *
 * A tenant names a group role that must be a role already — PostgreSQL keeps who is in it,
 * and the Roles page makes the role — and `platform.tenants` says in its own policies who
 * may write a row: an operator alone.
 */
export interface TenantDraft {
  /** The name the reader knows it by. */
  title: string
  /** The group role whose members belong to the tenant. */
  role: string
  /** The tenant above this one, where it sits under another. */
  parent_id?: string | null
  notes?: string | null
}

const parameters = (draft: TenantDraft) => [
  draft.title,
  draft.role,
  draft.parent_id ?? null,
  draft.notes ?? null,
]

/** The statement that makes a tenant: one INSERT, with the values under it. */
export const tenantStatement = (draft: TenantDraft) => ({
  sql: `INSERT INTO platform.tenants (title, role, parent_id, notes)
        VALUES ($1, $2, $3, $4) RETURNING id`,
  parameters: parameters(draft),
})

/** The statement that changes a tenant, under the version the reader saw. */
export const tenantUpdateStatement = (
  id: string,
  version: number | string,
  draft: TenantDraft
) => ({
  sql: `UPDATE platform.tenants
        SET title = $1, role = $2, parent_id = $3, notes = $4
        WHERE id = $5 AND version = $6`,
  parameters: [...parameters(draft), id, version],
})

/** The statement that takes a tenant away, under the version the reader saw. */
export const tenantRemoveStatement = (id: string, version: number | string) => ({
  sql: `DELETE FROM platform.tenants WHERE id = $1 AND version = $2`,
  parameters: [id, version],
})
