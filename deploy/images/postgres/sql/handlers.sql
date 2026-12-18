-- External handlers: the group whose members run the work a pipeline hands out. A handler is
-- a process outside PostgreSQL that connects as a role of its own, claims the jobs of the
-- handler it is, and finishes them. The jobs themselves are the installer's: this file makes
-- the group a deployment names as a handler's runner, as deploy/images/postgres/sql/pg_cron.sql makes
-- platform_jobs for the roles whose work is scheduled.
--
-- Run as the cluster superuser, or as the administrator of a managed server, in the database
-- the platform is installed in:
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f deploy/images/postgres/sql/handlers.sql
--
-- Run it again whenever: it leaves what it finds as it is. To take it away, DROP ROLE
-- platform_handlers, which leaves every handler that named it with no one to run it.
--
-- Nothing here grants a role the right to connect, or the right to read or write anything: a
-- handler does its work with its own role's grants and row policies, as a job of the
-- scheduler does. A role that runs handlers is a member of platform_users, for the platform's
-- own tables, and of this group, for the handlers that name it:
--
--   CREATE ROLE geocoder_worker LOGIN;
--   GRANT platform_users, platform_handlers TO geocoder_worker;
--   GRANT USAGE ON SCHEMA places TO geocoder_worker;   -- and what it writes, as it needs it
--
-- A handler is then registered by whoever may name this group as its runner — an operator, or
-- a member of it — and it is that row that says who may claim its work:
--
--   INSERT INTO platform.handlers (name, runner, notes)
--   VALUES ('geocoder', 'platform_handlers', 'Looks a place up and writes its boundary.');
--
-- Any role may be a runner; this group is the one a deployment makes for the purpose. Where it
-- does not exist, a handler that names it is registered by an operator and nobody may run it,
-- which is the same as a scheduler that is not installed.
DO $$
BEGIN
  IF to_regrole('platform_admins') IS NULL THEN
    RAISE EXCEPTION 'The platform is not installed in this database: run its installer first, which makes the roles this file is for.'
      USING ERRCODE = '42704';
  END IF;
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'platform_handlers') THEN
      CREATE ROLE platform_handlers NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE EXCEPTION 'platform_handlers is made by an administrator who may make roles: the cluster superuser, or the administrator of a managed server.'
      USING ERRCODE = '42501';
  END;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'platform_handlers'
               AND (rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls)) THEN
    RAISE EXCEPTION 'platform_handlers must be an unprivileged NOLOGIN group';
  END IF;
END $$;
