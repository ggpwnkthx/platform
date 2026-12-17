variable "name" {
  description = "Name of the static web app."
  type        = string
}

variable "resource_group_name" {
  description = "Resource group the static web app is made in."
  type        = string
}

variable "location" {
  description = "Azure region."
  type        = string
}

variable "sku_tier" {
  description = "Free or Standard. Standard adds an SLA, private endpoints and IP restrictions."
  type        = string
  default     = "Free"
}

variable "tags" {
  description = "Tags put on the static web app."
  type        = map(string)
  default     = {}
}
