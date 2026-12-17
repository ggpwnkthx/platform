variable "name_prefix" {
  description = "Prefix of the network's resource names."
  type        = string
}

variable "resource_group_name" {
  description = "Resource group the network is made in."
  type        = string
}

variable "location" {
  description = "Azure region."
  type        = string
}

variable "enabled" {
  description = "False leaves the stack without a network: the database keeps its public endpoint alone."
  type        = bool
  default     = true
}

variable "address_space" {
  description = "The network's address space. A /16 or larger, because the apps' subnet takes a /21 of it."
  type        = string
  default     = "10.20.0.0/16"

  validation {
    condition     = can(cidrhost(var.address_space, 0)) && tonumber(split("/", var.address_space)[1]) <= 16
    error_message = "The address space must be a CIDR block of /16 or larger."
  }
}

variable "tags" {
  description = "Tags put on the resources that take them."
  type        = map(string)
  default     = {}
}
