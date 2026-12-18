-- Scheduled jobs: pg_cron. The image preloads it, and the stacks this repository ships apply
-- this file, so a deployment made with them schedules jobs from the start; a server of your own
-- has it when it is configured as docs/operations.md says. It is beside the installer, as
-- guard.sql and harden.sql are: no site needs it, and the development build, which runs
-- PostgreSQL in the page, has no scheduler at all.
--
-- Run as the cluster superuser, or as the administrator of a managed server, in the database the
-- server names in cron.database_name, which is the image's POSTGRES_DB:
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f deploy/images/postgres/sql/pg_cron.sql
--
-- Run it again whenever: it leaves what it finds as it is. To take it away, DROP EXTENSION
-- pg_cron, which takes the jobs with it, and start the server with PLATFORM_PG_CRON=0.
--
-- On a managed server the administrator is not a superuser: the extension must be allowed there
-- (azure.extensions on Azure Database for PostgreSQL) and its library loaded
-- (shared_preload_libraries), and the scheduler's objects may belong to a role the
-- administrator does not own. Where that is so, the two blocks that change them say what they
-- could not do, and the extension is installed and usable by its owner all the same.
--
-- A job is a schedule and a command, kept in cron.job, that the server itself runs as the role
-- that scheduled it. That role's grants, row policies, stamps and row history apply to a job as
-- they do to anything else it does: nothing here makes a role able to do what it may not.
--
-- Who may schedule: the members of platform_jobs, a group for the roles whose work is
-- scheduled, and platform_admins, who administer the deployment. Everyone else is refused the
-- schema. pg_cron shows a role its own jobs alone, whatever it is a member of, so a job that
-- one person schedules is that person's, and is not another's to see or to change.
--
-- What a job may do is what its role may do, and a job may not run as a superuser at all when
-- the server is started as the image starts it. A job that has to run as another role, such as
-- a schema's owner group, is scheduled by the superuser:
--
--   SELECT cron.schedule_in_database('prune refresh tokens', '17 3 * * *',
--     $$DELETE FROM auth.refresh_tokens WHERE expires < extract(epoch from now()) * 1000$$,
--     'platform', 'auth');
--
-- Otherwise a role schedules its own, by name, which is how a schedule is kept in the site's SQL
-- and applied again without making a second job:
--
--   SELECT cron.schedule('nightly analyze', '23 4 * * *', 'ANALYZE campaigns.objectives');
--
-- The schedules are read in the server's cron.timezone, which is GMT unless the deployment says
-- otherwise. A job runs in one transaction, under the server's statement_timeout, unless its
-- command begins by setting its own: `SET statement_timeout = '10min'; ANALYZE …`.
DO $$
BEGIN
  IF coalesce(current_setting('cron.database_name', true), '') = '' THEN
    RAISE EXCEPTION 'This server does not preload pg_cron: the image does unless PLATFORM_PG_CRON is 0; on another server, set shared_preload_libraries and cron.database_name and restart it.'
      USING ERRCODE = '55000';
  END IF;
  IF to_regrole('platform_admins') IS NULL THEN
    RAISE EXCEPTION 'The platform is not installed in this database: run its installer first, which makes the roles this grants the scheduler to.'
      USING ERRCODE = '42704';
  END IF;
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'platform_jobs') THEN
      CREATE ROLE platform_jobs NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE EXCEPTION 'platform_jobs is made by an administrator who may make roles: the cluster superuser, or the administrator of a managed server.'
      USING ERRCODE = '42501';
  END;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'platform_jobs'
               AND (rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls)) THEN
    RAISE EXCEPTION 'platform_jobs must be an unprivileged NOLOGIN group';
  END IF;
END $$;

-- pg_cron may be created in the one database whose jobs the server reads, and refuses another.
-- A managed server refuses it as well until the extension is allowed there, and says so.
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- pg_cron opens its schema to every connection and lets it read, and delete, the rows of its
-- own jobs and their runs. Nobody but the two groups below is to reach any of it. The two
-- functions that would move a job to another database or another role are left as pg_cron
-- withholds them: they are the superuser's.
DO $$
BEGIN
  REVOKE ALL ON SCHEMA cron FROM PUBLIC;
  REVOKE ALL ON cron.job, cron.job_run_details FROM PUBLIC;
  REVOKE ALL ON SEQUENCE cron.jobid_seq, cron.runid_seq FROM PUBLIC;
  REVOKE ALL ON FUNCTION cron.schedule(text, text), cron.schedule(text, text, text),
    cron.unschedule(bigint), cron.unschedule(text) FROM PUBLIC;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'The scheduler''s schema and tables are another role''s to change, so pg_cron''s own grants stand: every connection that may use the schema reads the jobs and the runs of its own role. Run this as the role that owns them to close that.';
END $$;

DO $$
BEGIN
  GRANT USAGE ON SCHEMA cron TO platform_jobs, platform_admins;
  GRANT SELECT ON cron.job, cron.job_run_details TO platform_jobs, platform_admins;
  GRANT SELECT ON SEQUENCE cron.jobid_seq, cron.runid_seq TO platform_jobs, platform_admins;
  -- A job may clear its own runs, and nobody else's: pg_cron's row security says whose they
  -- are. cron.job_run_details grows with every run of every job, so a role that schedules one
  -- is given the means to prune its own.
  GRANT DELETE ON cron.job_run_details TO platform_jobs;
  GRANT EXECUTE ON FUNCTION cron.schedule(text, text), cron.schedule(text, text, text),
    cron.unschedule(bigint), cron.unschedule(text) TO platform_jobs, platform_admins;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'The scheduler could not be granted to platform_jobs and platform_admins: its objects are another role''s to grant. Until they are, only that role may schedule a job.';
END $$;
