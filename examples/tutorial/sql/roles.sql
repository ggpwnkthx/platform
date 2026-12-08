-- The roles of the tutorial example: the group that owns the library, the group that reads
-- it, and the administrator.
--
-- Run once, as the server's superuser, after packages/core/migrations/0001_platform.sql and
-- before the schema:
--   PGOPTIONS='-c deployment.admin=librarian@example.com' psql -1 -f sql/roles.sql \
--     -f sql/library.sql -f sql/views.sql -f sql/demo.sql
--
--   librarians   own the library schema: they administer its tables, and see every row
--   members      read the library, and see their own rows alone
--
-- The one person made here is the deployment's administrator, `deployment.admin`
-- (librarian@example.com when it is not set, as in the page). Everyone else is the
-- administrator's to make: the people of the page are dev/people.sql.

DO $$
DECLARE
  admin text := coalesce(nullif(current_setting('deployment.admin', true), ''), 'librarian@example.com');
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['librarians', 'members'] LOOP
    -- pg_roles, not to_regrole: a name with an @ in it is not an identifier to parse.
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', name);
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = admin) THEN
    EXECUTE format('CREATE ROLE %I LOGIN', admin);
  END IF;
  EXECUTE format('GRANT platform_users TO %I', admin);
  -- The administrator of the deployment administers the example: the group that owns the
  -- schema, with the right to admit others to it.
  EXECUTE format('GRANT librarians TO %I WITH ADMIN OPTION', admin);
  EXECUTE format('GRANT members TO %I WITH ADMIN OPTION', admin);
  -- And is an operator of the platform, who may make roles.
  EXECUTE format('GRANT platform_admins TO %I', admin);
END $$;

GRANT platform_users TO librarians, members;
