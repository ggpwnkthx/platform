# Sourced by the PostgreSQL image on first boot. The sample's deferred constraints
# require its schema and data to be applied as one transaction.
psql -X --no-password --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -1 -v ON_ERROR_STOP=1 -f /site-sql/platform.sql \
  -f /site-sql/schema.sql -f /site-sql/demo.sql
