variable "rule_set_id" {
  description = "Front Door rule set the headers are written into."
  type        = string
}

variable "name" {
  description = "Name of the rule."
  type        = string
  default     = "headers"
}

variable "headers_file" {
  description = "Absolute path of the built site's `_headers`."
  type        = string
}

variable "enabled" {
  description = "False makes no rule: the first apply, before the site is built."
  type        = bool
  default     = true
}
