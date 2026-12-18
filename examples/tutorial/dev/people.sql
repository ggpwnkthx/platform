-- The example's people, for PostgreSQL in the page alone (platform.json's `pglite.sql`): the
-- dev mode, the tutorial's own browser checks, and the site published to GitHub Pages. A
-- server is given none of them: its people are the ones its administrator makes, and they
-- sign in through the issuer.
--
-- Run last, as the superuser, after sql/demo.sql.

DO $$
DECLARE
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['sam@example.com', 'riley@example.com'] LOOP
    -- pg_roles, not to_regrole: a name with an @ in it is not an identifier to parse.
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name) THEN
      EXECUTE format('CREATE ROLE %I LOGIN', name);
    END IF;
    EXECUTE format('GRANT platform_users TO %I', name);
    EXECUTE format('GRANT members TO %I', name);
  END LOOP;
END $$;

-- In the page the administrator makes roles, as `deploy/images/postgres/sql/administrator.sql` lets the
-- administrator of a deployment do: the Roles page offers it, and the tutorial shows it.
ALTER ROLE "librarian@example.com" CREATEROLE;
