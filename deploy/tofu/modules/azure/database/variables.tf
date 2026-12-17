variable "name" {
  description = "Server name. The host is <name>.postgres.database.azure.com."
  type        = string
}

variable "resource_group_name" {
  description = "Resource group the server is made in."
  type        = string
}

variable "location" {
  description = "Azure region."
  type        = string
}

variable "database_name" {
  description = "The database the platform is installed in. The administrator makes it; see the operations guide."
  type        = string
  default     = "platform"
}

variable "postgresql_version" {
  description = "PostgreSQL version. The platform's installer needs 18 or newer."
  type        = string
  default     = "18"
}

variable "sku_name" {
  description = "Server SKU, such as B_Standard_B1ms for a small deployment."
  type        = string
  default     = "B_Standard_B1ms"
}

variable "storage_mb" {
  description = "Storage of the server, in megabytes."
  type        = number
  default     = 32768
}

variable "backup_retention_days" {
  description = "Days backups are kept."
  type        = number
  default     = 7
}

variable "high_availability_mode" {
  description = "SameZone or ZoneRedundant for a standby, null for none."
  type        = string
  default     = null
}

variable "public_network_access_enabled" {
  description = "Whether the server answers on its public endpoint. It is the only endpoint the stack gives it."
  type        = bool
  default     = true
}

variable "allowed_cidrs" {
  description = "Addresses allowed on the public endpoint, each a CIDR block: the operators who install, and the address the relay leaves by."
  type        = list(string)
  default     = []
}

variable "allow_azure_services" {
  description = "Allow every Azure service on the public endpoint. For a throwaway stack with no network: it is not a restriction."
  type        = bool
  default     = false
}

variable "administrator_upn" {
  description = "Microsoft Entra user who administers the server: its principal name, exactly as Entra spells it."
  type        = string
}

variable "tenant_id" {
  description = "Microsoft Entra tenant whose tokens the server takes."
  type        = string
}

variable "extensions" {
  description = "Extensions the server may create, which are allowlisted here before any site SQL runs."
  type        = list(string)
  default     = ["btree_gist", "pg_cron"]
}

variable "cron_enabled" {
  description = "Load pg_cron at start and keep its jobs in the platform's database."
  type        = bool
  default     = true
}

variable "statement_timeout_ms" {
  description = "Default statement and idle-in-transaction timeouts of every session, in milliseconds."
  type        = number
  default     = 15000
}

variable "parameters" {
  description = "Further server parameters, set only where the service allows them to be set."
  type        = map(string)
  default     = {}
}

variable "tags" {
  description = "Tags put on the server."
  type        = map(string)
  default     = {}
}
