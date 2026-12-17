# The response headers the built site asks for, applied at the edge. The storage origin sets
# none of its own, so the Content Security Policy, HSTS and the rest are written here from the
# build's `_headers`, which is the one place they are stated. Rebuilding the site after the
# issuer or the relay moves and applying again moves the policy with it.

locals {
  lines = var.enabled ? [for line in split("\n", file(var.headers_file)) : trimspace(line) if trimspace(line) != ""] : []
  paths = [for line in local.lines : line if startswith(line, "/")]
  # `Name: value`, the name alone being a header's own characters.
  named = "^(?<name>[A-Za-z][A-Za-z0-9-]*): (?<value>.*)$"
  headers = {
    for line in local.lines :
    regex(local.named, line).name => regex(local.named, line).value if can(regex(local.named, line))
  }
  # A rule takes five actions at most, so the headers are written by as many rules as they take.
  # A rule, like a rule set, is named with letters and numbers alone.
  groups = chunklist(
    [for name in sort(keys(local.headers)) : { name = name, value = local.headers[name] }],
    5,
  )
}

resource "azurerm_cdn_frontdoor_rule" "headers" {
  for_each = { for index, group in local.groups : index + 1 => group }

  name                      = "${replace(var.name, "/[^A-Za-z0-9]/", "")}${each.key}"
  cdn_frontdoor_rule_set_id = var.rule_set_id
  order                     = each.key

  actions {
    dynamic "response_header_action" {
      for_each = each.value

      content {
        header_action = "Overwrite"
        header_name   = response_header_action.value.name
        value         = response_header_action.value.value
      }
    }
  }

  lifecycle {
    precondition {
      condition     = local.paths == ["/*"]
      error_message = "The headers file must hold one block, for `/*`: the edge applies it to every response."
    }
  }
}
