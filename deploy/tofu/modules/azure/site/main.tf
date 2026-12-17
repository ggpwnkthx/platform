# The static site: a storage account's static website, and the Front Door that serves it on
# HTTPS. The storage endpoint sets no response headers of its own, so the edge in front is what
# applies the built `_headers` — the rules that do it are in the site-headers module, which is
# applied once the relay and the issuer have names to put in the policy.
#
# Hash routing means every address is a real file: there is no rewrite to the document.

resource "azurerm_storage_account" "this" {
  name                       = var.storage_account_name
  resource_group_name        = var.resource_group_name
  location                   = var.location
  account_tier               = "Standard"
  account_replication_type   = "LRS"
  account_kind               = "StorageV2"
  min_tls_version            = "TLS1_2"
  https_traffic_only_enabled = true

  # The static website is the one container the account serves anonymously, `$web`. Every
  # other container is private unless it is made otherwise.
  allow_nested_items_to_be_public = true

  tags = var.tags
}

resource "azurerm_storage_account_static_website" "this" {
  storage_account_id = azurerm_storage_account.this.id
  index_document     = "index.html"
}

locals {
  # Nothing is published until a build is there: the first apply makes the site without files.
  files = try(fileset(var.dist, "**"), toset([]))

  content_types = {
    css         = "text/css"
    gif         = "image/gif"
    gz          = "application/gzip"
    htm         = "text/html"
    html        = "text/html"
    ico         = "image/vnd.microsoft.icon"
    jpeg        = "image/jpeg"
    jpg         = "image/jpeg"
    js          = "text/javascript"
    json        = "application/json"
    map         = "application/json"
    mjs         = "text/javascript"
    otf         = "font/otf"
    pdf         = "application/pdf"
    png         = "image/png"
    svg         = "image/svg+xml"
    ttf         = "font/ttf"
    txt         = "text/plain"
    wasm        = "application/wasm"
    webmanifest = "application/manifest+json"
    webp        = "image/webp"
    woff        = "font/woff"
    woff2       = "font/woff2"
    xml         = "application/xml"
  }

  # What follows a file's last dot. A file without one has no extension.
  extension = "^.*\\.(?<extension>[^./]+)$"
}

# One blob per file of the build. A file that is gone from the build is gone from the site.
# The account's key is what uploads them, so shared key access stays on for the account: the
# edge reads `$web` anonymously and nothing else reads the account.
resource "azurerm_storage_blob" "file" {
  for_each = local.files

  name                   = each.value
  storage_account_name   = azurerm_storage_account.this.name
  storage_container_name = "$web"
  type                   = "Block"
  source                 = "${var.dist}/${each.value}"
  # A path is the same string however the file behind it changes, so the file's own hash is
  # what says that a rebuilt file is to be uploaded again.
  content_md5 = filemd5("${var.dist}/${each.value}")
  content_type = lookup(
    local.content_types,
    lower(try(regex(local.extension, each.value).extension, "")),
    "application/octet-stream",
  )

  # Caching is the host's own business: the built `_headers` says nothing of it. The edge
  # honours what the origin says, so it is said here.
  cache_control = (
    startswith(each.value, "assets/") || strcontains(each.value, "/assets/")
    ? var.assets_cache_control
    : var.document_cache_control
  )

  # The `$web` container these are written to is made with the static website.
  depends_on = [azurerm_storage_account_static_website.this]
}

resource "azurerm_cdn_frontdoor_profile" "this" {
  name                = var.profile_name
  resource_group_name = var.resource_group_name
  sku_name            = var.frontdoor_sku
  tags                = var.tags
}

resource "azurerm_cdn_frontdoor_endpoint" "this" {
  name                     = var.endpoint_name
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.this.id
  enabled                  = true
  tags                     = var.tags
}

resource "azurerm_cdn_frontdoor_origin_group" "this" {
  name                     = "${var.profile_name}-origin"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.this.id

  health_probe {
    protocol            = "Https"
    request_type        = "GET"
    path                = "/"
    interval_in_seconds = 60
  }

  load_balancing {
    sample_size                        = 4
    successful_samples_required        = 2
    additional_latency_in_milliseconds = 0
  }
}

resource "azurerm_cdn_frontdoor_origin" "storage" {
  name                           = "${var.profile_name}-storage"
  cdn_frontdoor_origin_group_id  = azurerm_cdn_frontdoor_origin_group.this.id
  host_name                      = azurerm_storage_account.this.primary_web_host
  origin_host_header             = azurerm_storage_account.this.primary_web_host
  certificate_name_check_enabled = true
  http_port                      = 80
  https_port                     = 443
  priority                       = 1
  weight                         = 1000
}

# The rule set the site's headers are written into. It is made here, empty, because the route
# refers to it; the rules come when the build they are read from exists. A rule set is named
# with letters and numbers alone.
resource "azurerm_cdn_frontdoor_rule_set" "this" {
  name                     = "${replace(var.profile_name, "/[^A-Za-z0-9]/", "")}rules"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.this.id
}

# The route is refused while the origin group still reads as empty, which it does for a moment
# after the origin is made. Nothing else waits for the edge, so the wait is here.
resource "time_sleep" "origin" {
  create_duration = "60s"

  triggers = {
    origin = azurerm_cdn_frontdoor_origin.storage.id
  }
}

resource "azurerm_cdn_frontdoor_route" "this" {
  name                          = "${var.profile_name}-route"
  cdn_frontdoor_endpoint_id     = azurerm_cdn_frontdoor_endpoint.this.id
  cdn_frontdoor_origin_group_id = azurerm_cdn_frontdoor_origin_group.this.id
  cdn_frontdoor_origin_ids      = [azurerm_cdn_frontdoor_origin.storage.id]
  cdn_frontdoor_rule_set_ids    = [azurerm_cdn_frontdoor_rule_set.this.id]

  patterns_to_match      = ["/*"]
  supported_protocols    = ["Http", "Https"]
  forwarding_protocol    = "HttpsOnly"
  https_redirect_enabled = true
  link_to_default_domain = true

  cache {
    query_string_caching_behavior = "IgnoreQueryString"
  }

  depends_on = [time_sleep.origin]
}
