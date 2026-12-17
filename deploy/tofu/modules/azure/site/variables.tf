variable "storage_account_name" {
  description = "Storage account name: lowercase letters and digits alone, and unique across Azure."
  type        = string
}

variable "resource_group_name" {
  description = "Resource group the site is made in."
  type        = string
}

variable "location" {
  description = "Azure region."
  type        = string
}

variable "profile_name" {
  description = "Name of the Front Door profile that serves the site."
  type        = string
}

variable "endpoint_name" {
  description = "Name of the Front Door endpoint. Its host is <name>.<zone>.azurefd.net."
  type        = string
}

variable "frontdoor_sku" {
  description = "Front Door SKU. Premium adds private origins and the web application firewall."
  type        = string
  default     = "Standard_AzureFrontDoor"
}

variable "dist" {
  description = "Absolute path of the built site to publish. Empty, or a path with no build in it, publishes nothing."
  type        = string
  default     = ""
}

variable "assets_cache_control" {
  description = "Cache-Control of the hashed files under assets/, which never change under their name."
  type        = string
  default     = "public, max-age=31536000, immutable"
}

variable "document_cache_control" {
  description = "Cache-Control of everything else, the document and config.json among them: always revalidated."
  type        = string
  default     = "no-cache"
}

variable "tags" {
  description = "Tags put on the resources that take them."
  type        = map(string)
  default     = {}
}
