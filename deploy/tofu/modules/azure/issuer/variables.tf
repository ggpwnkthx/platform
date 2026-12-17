variable "display_name" {
  description = "Name the application is shown under."
  type        = string
}

variable "redirect_uris" {
  description = "Where Entra may send a person back to: the site's exact origin, with the trailing slash the interface sends. The browser redeems the code from that origin, so it is registered as a single-page application's."
  type        = set(string)
}

variable "tenant_id" {
  description = "Microsoft Entra tenant the application is registered in."
  type        = string
}

variable "resource_app_id" {
  description = "Application ID of the database's own API, which the token is asked for."
  type        = string
  default     = "123cd850-d9df-40bd-94d5-c9f07b7fa203"
}

variable "resource_scope_id" {
  description = "ID of that API's user_impersonation scope."
  type        = string
  default     = "cef99a3a-4cd3-4408-8143-4375d1e38a17"
}
