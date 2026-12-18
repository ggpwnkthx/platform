# Applied once, by the image's own entrypoint, when it makes the cluster: the platform's
# installer, the scheduler, and the hardening a server of our own can have. It runs over the
# container's socket as the cluster's own superuser, and it does not run again: a cluster that
# already has data is left alone, which is what makes a restored one safe to start.
#
# The image's own first script (deploy/images/postgres/init.sh) has already made the administrator a
# superuser with no password, so deploy/images/postgres/sql/administrator.sql is not needed here.
psql -X --no-password --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -1 -v ON_ERROR_STOP=1 -f /platform-sql/platform.sql

# The scheduler, which the server preloads unless PLATFORM_PG_CRON is 0. It is applied after
# the installer, whose roles it grants the right to schedule.
if [ "${PLATFORM_PG_CRON:-1}" = 1 ]; then
  psql -X --no-password --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -1 -v ON_ERROR_STOP=1 -f /deploy-sql/pg_cron.sql
fi

# What an ordinary role may not do to a table, and the role catalogs hidden from it. Both need
# a superuser, which a server of our own has.
if [ "${PLATFORM_HARDEN:-0}" = 1 ]; then
  psql -X --no-password --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -1 -v ON_ERROR_STOP=1 -f /deploy-sql/harden.sql -f /deploy-sql/guard.sql
fi
