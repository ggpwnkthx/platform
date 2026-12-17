variable "name" {
  description = "Name of the container app."
  type        = string
}

variable "resource_group_name" {
  description = "Resource group the container app is made in."
  type        = string
}

variable "location" {
  description = "Azure region."
  type        = string
}

variable "container_app_environment_id" {
  description = "Environment the container app runs in. Its default domain names the app."
  type        = string
}

variable "workload_profile_name" {
  description = "Workload profile of the environment the app runs on."
  type        = string
  default     = "Consumption"
}

variable "image" {
  description = "Image of the relay, by registry and tag."
  type        = string
}

variable "registry_server" {
  description = "Registry the image is pulled from, where it is one the stack gives the app's identity the pull role on. Null for a public image elsewhere."
  type        = string
  default     = null
}

variable "registry_id" {
  description = "Resource ID of that registry, or null for a public image elsewhere."
  type        = string
  default     = null
}

variable "target_port" {
  description = "Port the relay listens on."
  type        = number
  default     = 8081
}

variable "origins" {
  description = "RELAY_ORIGINS: the exact HTTPS origins allowed to open a session, comma-separated."
  type        = string
}

variable "database_host" {
  description = "PostgreSQL host the relay carries sessions to."
  type        = string
}

variable "database_port" {
  description = "PostgreSQL port."
  type        = number
  default     = 5432
}

variable "database_name" {
  description = "The only database a session may open."
  type        = string
  default     = "platform"
}

variable "upstream_auth" {
  description = "RELAY_UPSTREAM_AUTH: oauth for PostgreSQL's own challenge, password for a managed server that takes the token as one."
  type        = string
  default     = "password"
}

variable "upstream_alpn" {
  description = "RELAY_UPSTREAM_ALPN: off where the database's gateway negotiates no ALPN."
  type        = string
  default     = "off"
}

variable "max_sessions" {
  description = "Sessions one replica may hold at once."
  type        = number
  default     = 32
}

variable "per_ip" {
  description = "Sessions one address may hold at once."
  type        = number
  default     = 32
}

variable "per_role" {
  description = "Sessions one role may hold at once."
  type        = number
  default     = 4
}

variable "max_logging_in" {
  description = "Sessions that may be logging in at once, before the database has accepted a token."
  type        = number
  default     = 8
}

variable "login_seconds" {
  description = "How long a session may take to log in."
  type        = number
  default     = 10
}

variable "upgrades_per_ip" {
  description = "Upgrade attempts one address may make in a second."
  type        = number
  default     = 32
}

variable "session_seconds" {
  description = "Longest a session may last. An edge that closes idle connections sooner should be given a shorter one."
  type        = number
  default     = 900
}

variable "metrics_bind" {
  description = "Where the relay's metrics are served, or off. The edge reaches only the target port."
  type        = string
  default     = "off"
}

variable "environment" {
  description = "Further environment variables of the relay."
  type        = map(string)
  default     = {}
}

variable "cpu" {
  description = "vCPU of the container."
  type        = number
  default     = 0.25
}

variable "memory" {
  description = "Memory of the container."
  type        = string
  default     = "0.5Gi"
}

variable "min_replicas" {
  description = "Replicas kept running. Zero lets the relay stop when nobody is signed in, and start on the next session."
  type        = number
  default     = 1
}

variable "max_replicas" {
  description = "Most replicas the scale rule may add. Each holds limits of its own, so the caps multiply."
  type        = number
  default     = 3
}

variable "concurrent_sessions" {
  description = "Open sessions at which a replica is added."
  type        = string
  default     = "20"
}

variable "tags" {
  description = "Tags put on the container app."
  type        = map(string)
  default     = {}
}
