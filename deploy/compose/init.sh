# Sourced by the PostgreSQL image on first boot. The sample's deferred constraints
# require its schema and data to be applied as one transaction.
psql -X --no-password --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -1 -v ON_ERROR_STOP=1 -f /platform-sql/0001_platform.sql \
  -f /site-sql/roles.sql -f /site-sql/campaigns.sql -f /site-sql/audiences.sql \
  -f /site-sql/places.sql -f /site-sql/measurement.sql \
  -f /site-sql/views.sql -f /site-sql/demo.sql
