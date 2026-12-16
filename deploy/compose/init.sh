# Sourced by the PostgreSQL image on first boot. The sample's deferred constraints
# require its schema and data to be applied as one transaction.
psql -X --no-password --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -1 -v ON_ERROR_STOP=1 -f /platform-sql/0001_platform.sql \
  -f /platform-sql/0002_workflow.sql \
  -f /platform-sql/0003_settings.sql \
  -f /platform-sql/0004_dashboards.sql \
  -f /platform-sql/0005_dashboard_widgets.sql \
  -f /platform-sql/0006_jobs.sql \
  -f /site-sql/roles.sql -f /site-sql/campaigns.sql -f /site-sql/audiences.sql \
  -f /site-sql/places.sql -f /site-sql/measurement.sql \
  -f /site-sql/views.sql -f /site-sql/demo.sql
# The scheduler, which the server preloads unless PLATFORM_PG_CRON is 0. It is applied after
# the migration, whose roles it grants the right to schedule.
if [ "${PLATFORM_PG_CRON:-1}" = 1 ]; then
  psql -X --no-password --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -1 -v ON_ERROR_STOP=1 -f /deploy-sql/pg_cron.sql
fi
