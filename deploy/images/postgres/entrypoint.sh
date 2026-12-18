#!/bin/sh
# Writes the client authentication rules, then hands over to the image's own entrypoint.
#
#   PLATFORM_OIDC_ISSUER   Required. The one issuer whose tokens are accepted: packages/auth.
#   PLATFORM_OIDC_CLAIM    Token claim that must equal the PostgreSQL role name. Default: email.
#   PLATFORM_OIDC_JWKS_URL Optional. Where this server fetches the issuer's discovery document
#                          when the issuer's own URL is not reachable from here.
#   PLATFORM_OIDC_CA       Optional. PEM certificate for the issuer's private CA.
#   PLATFORM_ADMIN         Optional. The person who installs and administers this server, as the
#                          claim names them: admin@example.com. A new cluster is given that role,
#                          a superuser with no password, who signs in with a token like anyone
#                          else. Without it the only administrator is this container's own socket.
#   PLATFORM_HBA_HOST      hostssl (default) or host for a plaintext test environment.
#   PLATFORM_TOKEN_ONLY_FROM
#                          Optional. Comma-separated CIDR blocks, such as the network of the
#                          WebSocket relay the interface reaches PostgreSQL through. From them
#                          PLATFORM_ADMIN does not log in at all: a token that names the
#                          administrator is not a way in through the interface.
#   PLATFORM_ADMIN_FROM    Required with PLATFORM_ADMIN. Comma-separated operator CIDR blocks.
#                          With it PLATFORM_ADMIN logs in from those and from nowhere else, so
#                          a network nobody thought of is not a way in for the administrator.
#   PLATFORM_HBA_DATABASES Optional. Comma-separated names of the databases a token opens over
#                          the network. Default: POSTGRES_DB when the cluster is made with one,
#                          and otherwise all. The relay carries whichever name a client asks
#                          for, so a database that is not named here is not reached through it.
#                          The administrator, from PLATFORM_ADMIN_FROM, reaches them all.
#   PLATFORM_STATEMENT_TIMEOUT
#                          Optional. How long a statement of any session may run, and how long
#                          a transaction may sit idle, as a duration such as 15s. Default: 15s.
#                          It is a default, not a wall: a role that runs its own SQL may raise
#                          its own, as it may on any PostgreSQL server. What bounds a session
#                          whatever it runs is the relay's lifetime and session limits.
#   PLATFORM_PG_CRON       "1" (the default) preloads pg_cron, the job scheduler, for the database
#                          named by POSTGRES_DB; deploy/images/postgres/sql/pg_cron.sql makes its extension, and
#                          the stacks this repository ships apply that. "0" leaves it out: no
#                          library is loaded and nothing is scheduled. The jobs run as background
#                          workers, because the network takes tokens alone and no login has a
#                          password; a job may not run as a superuser; five jobs may run at once.
#                          The schedules are read in GMT: pass `-c cron.timezone=…` in the
#                          container's command to say otherwise. Every one of these is a setting
#                          of the server itself, so it takes a restart.
#
# No login has a password. POSTGRES_PASSWORD is refused, not ignored.
set -eu

issuer=${PLATFORM_OIDC_ISSUER:?PLATFORM_OIDC_ISSUER must name the OpenID Connect issuer}
claim=${PLATFORM_OIDC_CLAIM:-email}
host=${PLATFORM_HBA_HOST:-hostssl}
superuser=${POSTGRES_USER:-postgres}
admin=${PLATFORM_ADMIN:-}
timeout=${PLATFORM_STATEMENT_TIMEOUT:-15s}
cron=${PLATFORM_PG_CRON:-1}

if [ -n "${POSTGRES_PASSWORD:-}${POSTGRES_PASSWORD_FILE:-}" ]; then
  echo "POSTGRES_PASSWORD is not used here: no login has a password. Name the administrator in PLATFORM_ADMIN; they sign in with a token." >&2
  exit 1
fi
case $issuer in http://*|https://*) ;; *) echo "PLATFORM_OIDC_ISSUER must be an http(s) URL" >&2; exit 1 ;; esac
for value in "$issuer" "$claim" "$superuser" "$admin" "${PLATFORM_OIDC_JWKS_URL:-}"; do
  case $value in *[[:space:]\"\'\\,]*) echo "Unsupported character in: $value" >&2; exit 1 ;; esac
done
case $host in host|hostssl) ;; *) echo "PLATFORM_HBA_HOST must be host or hostssl" >&2; exit 1 ;; esac
case $timeout in *[!0-9a-z.]*|'') echo "PLATFORM_STATEMENT_TIMEOUT must be a duration, such as 15s" >&2; exit 1 ;; esac
case $cron in 0|1) ;; *) echo "PLATFORM_PG_CRON must be 1 or 0" >&2; exit 1 ;; esac
if [ -n "${PLATFORM_OIDC_CA:-}" ]; then
  install -m 0644 "$PLATFORM_OIDC_CA" /usr/local/share/ca-certificates/platform-issuer.crt
  update-ca-certificates
fi
# The databases a token opens. Each name is quoted, so that one spelled like a keyword of the
# rules is a name; `all` alone is the keyword.
named=${PLATFORM_HBA_DATABASES:-${POSTGRES_DB:-all}}
case $named in *[[:space:]\"\'\\]*) echo "Unsupported character in: $named" >&2; exit 1 ;; esac
if [ "$named" = all ]; then
  databases=all
else
  databases=''
  for name in $(printf '%s' "$named" | tr ',' ' '); do
    databases="${databases:+$databases,}\"$name\""
  done
  [ -n "$databases" ] || { echo "PLATFORM_HBA_DATABASES names no database" >&2; exit 1; }
fi
token_only=''
for block in $(printf '%s' "${PLATFORM_TOKEN_ONLY_FROM:-}" | tr ',' ' '); do
  case $block in
    *[!0-9a-fA-F.:/]*|'') echo "PLATFORM_TOKEN_ONLY_FROM must list CIDR blocks: $block" >&2; exit 1 ;;
  esac
  if [ -n "$admin" ]; then
    token_only="$token_only$host   all  \"$admin\"      $block  reject
"
  fi
done
# The networks the administrator logs in from, when the deployment names them: those, and
# then a rule that refuses that role from everywhere else.
admin_from=''
for block in $(printf '%s' "${PLATFORM_ADMIN_FROM:-}" | tr ',' ' '); do
  case $block in
    *[!0-9a-fA-F.:/]*|'') echo "PLATFORM_ADMIN_FROM must list CIDR blocks: $block" >&2; exit 1 ;;
  esac
  if [ -z "$admin" ]; then
    echo "PLATFORM_ADMIN_FROM needs PLATFORM_ADMIN: it says where that role logs in from" >&2
    exit 1
  fi
  admin_from="$admin_from$host   all  \"$admin\"      $block  oauth issuer=\"$issuer\" scope=\"\"
"
done
if [ -n "$admin" ] && [ -z "$admin_from" ]; then
  echo "PLATFORM_ADMIN requires PLATFORM_ADMIN_FROM to restrict network superuser access" >&2
  exit 1
fi
if [ -n "$admin_from" ]; then
  admin_from="$admin_from$host   all  \"$admin\"      all  reject
"
fi

# The socket inside the container is the image's own administrative path, as upstream ships it:
# it makes the cluster, answers the health check, and is the way in when the issuer is not.
# Over the network a token from the issuer is the only way in, and the validator names the role
# it belongs to. The server's own superuser is not a role a token may name: it has no login
# over the network at all. From the relay's networks neither has the administrator: the first
# matching rule decides, so those rules come before the one that lets everyone in. That last
# rule names the databases a token opens: any other is refused, having no rule at all.
# psql asks for no scope, and a login needs none beyond the email, so none is required.
cat > /etc/platform/pg_hba.conf <<HBA
local   all  all                trust
$host   all  "$superuser"      all  reject
$token_only$admin_from$host   $databases  all           all  oauth issuer="$issuer" scope=""
HBA

# The image's own entrypoint makes no cluster without a password for its superuser. It is given
# one that nobody keeps, and the rules it writes into the data directory refuse the network;
# the cluster's first script (init.sh) then takes that password away again.
POSTGRES_PASSWORD=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
POSTGRES_HOST_AUTH_METHOD=reject
export POSTGRES_PASSWORD POSTGRES_HOST_AUTH_METHOD

if [ "${1:-}" = postgres ]; then
  # What the revisions do not record is written to the server's log: who connected and as whom,
  # and every statement that changes a role, a grant, a policy or a table. These come before the
  # caller's own settings, so a deployment that logs otherwise says so and is obeyed.
  #
  # The timeouts come before them too, and are the server's own: the interface sets what it
  # was built with, and a reader who runs their own SQL may set anything. A session that is
  # left to run is bounded by the relay's lifetime whatever the session says.
  shift
  set -- postgres -c log_connections=on -c log_statement=ddl -c authentication_timeout=30s \
    -c "statement_timeout=$timeout" -c "idle_in_transaction_session_timeout=$timeout" "$@"
  set -- "$@" \
    -c hba_file=/etc/platform/pg_hba.conf \
    -c oauth_validator_libraries=pg_oidc_validator \
    -c "pg_oidc_validator.authn_field=$claim"
  # The server speaks TLS, because the relay does: it connects with the protocol's own ALPN,
  # and checks the certificate. The certificate is the deployment's, for the name it answers on.
  if [ -n "${PLATFORM_TLS_CERT:-}" ] && [ -n "${PLATFORM_TLS_KEY:-}" ]; then
    # The key is copied, because it is mounted for a reader that is not the server's own
    # user: the server reads a copy it alone may read.
    install -o postgres -g postgres -m 0600 "$PLATFORM_TLS_KEY" /etc/platform/server.key
    install -o postgres -g postgres -m 0644 "$PLATFORM_TLS_CERT" /etc/platform/server.crt
    set -- "$@" \
      -c ssl=on \
      -c ssl_cert_file=/etc/platform/server.crt \
      -c ssl_key_file=/etc/platform/server.key
  fi
  if [ -n "${PLATFORM_OIDC_JWKS_URL:-}" ]; then
    set -- "$@" -c "pg_oidc_validator.discovery_url_override=$PLATFORM_OIDC_JWKS_URL"
  fi
  # The scheduler, which the deployment has unless it says otherwise. Its metadata lives in one
  # database of the cluster, and the extension may be created in that one alone. The jobs are
  # background workers: no connection, so no authentication rule to open; and none of them may be
  # a superuser's. What a job may do is what its own role may do, row security included.
  if [ "$cron" = 1 ]; then
    cron_database=${POSTGRES_DB:-postgres}
    case $cron_database in *[!a-zA-Z0-9_.-]*|'') echo "PLATFORM_PG_CRON needs POSTGRES_DB to name the database its jobs are kept in" >&2; exit 1 ;; esac
    set -- "$@" \
      -c shared_preload_libraries=pg_cron \
      -c "cron.database_name=$cron_database" \
      -c cron.use_background_workers=on \
      -c cron.enable_superuser_jobs=off \
      -c cron.max_running_jobs=5 \
      -c max_worker_processes=16
  fi
fi
exec docker-entrypoint.sh "$@"
