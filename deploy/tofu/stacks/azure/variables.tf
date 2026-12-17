variable "subscription_id" {
  description = "Azure subscription. Null takes the one `az account set` chose."
  type        = string
  default     = null
}

variable "tenant_id" {
  description = "Microsoft Entra tenant. Null takes the one the signed-in account belongs to."
  type        = string
  default     = null
}

variable "name_prefix" {
  description = "Prefix of the deployment's resource names."
  type        = string
  default     = "platform"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,11}$", var.name_prefix))
    error_message = "The prefix is two to twelve lowercase letters, digits and hyphens, and starts with a letter."
  }
}

variable "environment" {
  description = "What the deployment is for, such as dev. It names the resource group with the prefix."
  type        = string
  default     = "dev"
}

variable "location" {
  description = "Azure region."
  type        = string
  default     = "centralus"
}

variable "administrator_upn" {
  description = "Microsoft Entra user who administers the database: their principal name, exactly as Entra spells it."
  type        = string
}

variable "operator_cidrs" {
  description = "Addresses the database is installed from, each a CIDR block. The public endpoint allows them alone."
  type        = list(string)
}

variable "network_enabled" {
  description = "Place the apps and the database in a network of their own. False leaves the database on its public endpoint, open to Azure as a whole."
  type        = bool
  default     = true
}

variable "address_space" {
  description = "The network's address space, a /16 or larger."
  type        = string
  default     = "10.20.0.0/16"
}

variable "site_dist" {
  description = "The built site to publish, relative to this directory. Nothing is published until it is there."
  type        = string
  default     = "../../../../examples/campaigns/.dist"
}

variable "frontdoor_sku" {
  description = "Front Door SKU. Premium adds private origins and the web application firewall."
  type        = string
  default     = "Standard_AzureFrontDoor"
}

variable "relay_image" {
  description = "The relay's image, by registry and tag, such as ghcr.io/owner/repository/relay:<commit>. Null makes a registry of the stack's own, and the image is pushed to it."
  type        = string
  default     = null
}

variable "relay_image_tag" {
  description = "Tag of the relay image in the deployment's own registry."
  type        = string
  default     = "dev"
}

variable "relay_min_replicas" {
  description = "Relay replicas kept running. Zero lets the relay stop when nobody is signed in."
  type        = number
  default     = 1
}

variable "relay_max_replicas" {
  description = "Most relay replicas the scale rule may add."
  type        = number
  default     = 3
}

variable "relay_concurrent_sessions" {
  description = "Open sessions at which a relay replica is added."
  type        = string
  default     = "20"
}

variable "relay_max_sessions" {
  description = "Sessions one relay replica may hold at once."
  type        = number
  default     = 32
}

variable "relay_per_ip" {
  description = "Sessions one address may hold at once."
  type        = number
  default     = 32
}

variable "relay_per_role" {
  description = "Sessions one role may hold at once."
  type        = number
  default     = 4
}

variable "relay_max_logging_in" {
  description = "Sessions that may be logging in at once, before the database has accepted a token."
  type        = number
  default     = 8
}

variable "relay_login_seconds" {
  description = "How long a session may take to log in."
  type        = number
  default     = 10
}

variable "relay_upgrades_per_ip" {
  description = "Upgrade attempts one address may make in a second."
  type        = number
  default     = 32
}

variable "relay_session_seconds" {
  description = "Longest a relay session may last. The environment's ingress closes a connection it has not heard on for four minutes, so the relay ends its sessions first, and says why."
  type        = number
  default     = 200
}

variable "postgresql_sku_name" {
  description = "Database server SKU."
  type        = string
  default     = "B_Standard_B1ms"
}

variable "postgresql_storage_mb" {
  description = "Database server storage, in megabytes."
  type        = number
  default     = 32768
}

variable "postgresql_backup_retention_days" {
  description = "Days database backups are kept."
  type        = number
  default     = 7
}

variable "postgresql_high_availability_mode" {
  description = "SameZone or ZoneRedundant for a standby, null for none."
  type        = string
  default     = null
}

variable "postgresql_extensions" {
  description = "Extensions the server may create."
  type        = list(string)
  default     = ["btree_gist", "pg_cron"]
}

variable "postgresql_cron_enabled" {
  description = "Load pg_cron at start and keep its jobs in the platform's database."
  type        = bool
  default     = true
}

variable "postgresql_parameters" {
  description = "Further database server parameters, set only where the service allows them to be set."
  type        = map(string)
  default     = {}
}

variable "statement_timeout_ms" {
  description = "Default statement and idle-in-transaction timeouts of every session, in milliseconds."
  type        = number
  default     = 15000
}

variable "tags" {
  description = "Tags put on the deployment's resources."
  type        = map(string)
  default     = {}
}
