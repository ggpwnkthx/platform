output "headers" {
  description = "The headers the edge writes, by name."
  value       = keys(local.headers)
}
