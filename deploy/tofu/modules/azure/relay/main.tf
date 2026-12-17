# The relay on Container Apps, behind the environment's HTTP ingress. The ingress ends the
# browser's TLS, so the relay is run without TLS of its own and takes the client's address from
# the X-Forwarded-For the ingress writes. What that asks of the deployment is in
# docs/operations.md: the listener is reached only through the ingress, and the edge's timeouts
# bound a session.
#
# The relay's own TLS stays the default everywhere else; this module is the one place it is off.

locals {
  environment = merge(
    {
      # The ingress reaches the container on the pod's address, not the loopback.
      RELAY_BIND            = "0.0.0.0"
      RELAY_PORT            = tostring(var.target_port)
      RELAY_TLS             = "off"
      RELAY_PEER            = "forwarded"
      RELAY_ORIGINS         = var.origins
      PGHOST                = var.database_host
      PGPORT                = tostring(var.database_port)
      PGDATABASE            = var.database_name
      RELAY_UPSTREAM_AUTH   = var.upstream_auth
      RELAY_UPSTREAM_ALPN   = var.upstream_alpn
      RELAY_MAX_SESSIONS    = tostring(var.max_sessions)
      RELAY_PER_IP          = tostring(var.per_ip)
      RELAY_PER_ROLE        = tostring(var.per_role)
      RELAY_MAX_LOGGING_IN  = tostring(var.max_logging_in)
      RELAY_LOGIN_SECONDS   = tostring(var.login_seconds)
      RELAY_UPGRADES_PER_IP = tostring(var.upgrades_per_ip)
      RELAY_SESSION_SECONDS = tostring(var.session_seconds)
      RELAY_METRICS_BIND    = var.metrics_bind
    },
    var.environment,
  )
}

locals {
  # An image in a registry the stack knows is pulled with an identity it gives the pull role.
  # An image from anywhere else is pulled as it is: a public image needs no identity and no
  # credentials.
  pulls = var.registry_id == null ? [] : [1]
}

# The identity the app pulls its image with. It is made and given the registry's pull role
# before the app exists, so that the app's first revision finds its image: an identity made with
# the app is not given the role until the app is made, and a revision that cannot pull fails.
resource "azurerm_user_assigned_identity" "this" {
  count = length(local.pulls)

  name                = "${var.name}-pull"
  resource_group_name = var.resource_group_name
  location            = var.location
  tags                = var.tags
}

resource "azurerm_role_assignment" "pull" {
  count = length(local.pulls)

  scope                            = var.registry_id
  role_definition_name             = "AcrPull"
  principal_id                     = azurerm_user_assigned_identity.this[0].principal_id
  skip_service_principal_aad_check = true
}

resource "azurerm_container_app" "this" {
  name                         = var.name
  resource_group_name          = var.resource_group_name
  container_app_environment_id = var.container_app_environment_id
  workload_profile_name        = var.workload_profile_name
  revision_mode                = "Single"
  tags                         = var.tags

  dynamic "identity" {
    for_each = local.pulls

    content {
      type         = "UserAssigned"
      identity_ids = [azurerm_user_assigned_identity.this[0].id]
    }
  }

  dynamic "registry" {
    for_each = local.pulls

    content {
      server   = var.registry_server
      identity = azurerm_user_assigned_identity.this[0].id
    }
  }

  ingress {
    external_enabled           = true
    target_port                = var.target_port
    transport                  = "http"
    allow_insecure_connections = false

    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  template {
    min_replicas = var.min_replicas
    max_replicas = var.max_replicas

    container {
      name   = "relay"
      image  = var.image
      cpu    = var.cpu
      memory = var.memory

      dynamic "env" {
        for_each = local.environment

        content {
          name  = env.key
          value = env.value
        }
      }

      # The listener is plain HTTP here, so the relay's own answers are what the probes read.
      liveness_probe {
        transport               = "HTTP"
        port                    = var.target_port
        path                    = "/health"
        initial_delay           = 5
        interval_seconds        = 30
        timeout                 = 5
        failure_count_threshold = 3
      }

      # A replica that holds all the sessions it may says it is busy, and the ingress sends the
      # next session to another.
      readiness_probe {
        transport               = "HTTP"
        port                    = var.target_port
        path                    = "/ready"
        interval_seconds        = 10
        timeout                 = 5
        failure_count_threshold = 3
      }
    }

    # A session is a long-lived connection, which an HTTP scale rule does not count: it sees
    # the upgrade and the close, not what is open between them. The TCP rule counts them.
    tcp_scale_rule {
      name                = "sessions"
      concurrent_requests = var.concurrent_sessions
    }
  }

  depends_on = [azurerm_role_assignment.pull]
}
