/**
 * The privileges that are not on a table: what a role is given on the things made later,
 * and what is granted on the objects that are not tables.
 */

/** A default grant: what a role is given on the things made later. */
export interface DefaultGrantInfo {
  for_role: string
  schema: string | null
  objects: string
  grantee: string
  privilege: string
  grantable: boolean
}

/** A grant on a thing that is not a table: a sequence, a routine, a type. */
export interface ObjectGrantInfo {
  schema: string
  objects: string
  name: string
  grantee: string
  privilege: string
  grantable: boolean
}
