variable "name" {
  description = "Registry name: letters and digits alone, and unique across Azure."
  type        = string
}

variable "resource_group_name" {
  description = "Resource group the registry is made in."
  type        = string
}

variable "location" {
  description = "Azure region."
  type        = string
}

variable "sku" {
  description = "Registry SKU."
  type        = string
  default     = "Basic"
}

variable "tags" {
  description = "Tags put on the registry."
  type        = map(string)
  default     = {}
}
