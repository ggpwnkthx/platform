-- The administrator of a deployment that applies no site of its own: the role named in
-- deployment.admin may sign in, administers roles, admits people to the platform, and may
-- make schemas. Run beside the server, as its own superuser:
--
--   PGOPTIONS='-c deployment.admin=admin@example.com' psql -1 -f deploy/images/postgres/sql/administrator.sql
--
-- A managed server has no superuser, and there the administrator is this role: the script is
-- then run by the role it names. A role may not alter itself, nor grant back the ADMIN option
-- its own grant gave it, so what that role already has is left as it is. The installer gives
-- its own caller these memberships, and the service gives its administrator CREATEROLE.
DO $$
DECLARE admin text := current_setting('deployment.admin');
BEGIN
  IF to_regrole(quote_ident(admin)) IS NULL THEN EXECUTE format('CREATE ROLE %I LOGIN', admin); END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = admin AND rolcreaterole) THEN
    EXECUTE format('ALTER ROLE %I CREATEROLE', admin);
  END IF;
  IF (SELECT count(*) FROM pg_auth_members m
        JOIN pg_roles r ON r.oid = m.member
        JOIN pg_roles g ON g.oid = m.roleid
      WHERE r.rolname = admin AND g.rolname IN ('platform_users', 'platform_admins')
        AND m.admin_option) < 2 THEN
    EXECUTE format('GRANT platform_users, platform_admins TO %I WITH ADMIN OPTION', admin);
  END IF;
  EXECUTE format('GRANT CREATE ON DATABASE %I TO %I', current_database(), admin);
END $$;
