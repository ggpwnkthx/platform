export interface Identity {
  username: string
  effective_role: string
  database: string
  platform_version: string | null
  server_version: string
  can_create_schema: boolean
  is_operator: boolean
  /** The roles the caller may admit members to. */
  admits: string[]
}
