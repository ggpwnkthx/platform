-- What a deployment has left open: how the server lets people in, and what its tables
-- lack. Run as whoever is to be told — a superuser is told everything:
--
--   psql -f deploy/images/postgres/sql/doctor.sql
--
-- Each row is a problem, a note, or a check that passed; a check the caller has no right to
-- make is said as skipped. Nothing is changed.
CREATE FUNCTION pg_temp.doctor() RETURNS TABLE(finding text, said text)
LANGUAGE plpgsql AS $$
DECLARE
  rule record;
  open_rules int := 0;
  names text;
  orphan int;
  runs int;
  managed boolean;
BEGIN
  -- A managed server, which authenticates with an identity service of its own and has no
  -- superuser: Azure names itself in the parameter its extension allowlist is set by.
  managed := current_setting('azure.extensions', true) IS NOT NULL;
  RETURN QUERY SELECT 'ok', format('%s on PostgreSQL %s, platform %s, as %s', current_database(),
    current_setting('server_version'), (SELECT version FROM platform.installation), session_user);
  BEGIN
    IF coalesce(current_setting('oauth_validator_libraries', true), '') = '' THEN
      RETURN QUERY SELECT 'problem', 'oauth_validator_libraries is empty: no token validator. A managed server authenticates with its own identity service instead, and has none to set.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_hba_file_rules WHERE auth_method = 'oauth') THEN
      RETURN QUERY SELECT 'problem', 'pg_hba.conf has no oauth rule: nobody can sign in with a token';
    END IF;
    FOR rule IN SELECT * FROM pg_hba_file_rules WHERE type IS DISTINCT FROM 'local' ORDER BY rule_number LOOP
      IF rule.error IS NOT NULL THEN
        open_rules := open_rules + 1;
        RETURN QUERY SELECT 'problem', format('pg_hba.conf rule %s: %s', rule.rule_number, rule.error);
      ELSIF rule.auth_method NOT IN ('oauth', 'reject') THEN
        open_rules := open_rules + 1;
        RETURN QUERY SELECT 'problem', format('pg_hba.conf rule %s: %s %s %s lets logins in without a token',
          rule.rule_number, rule.type, array_to_string(rule.user_name, ','), rule.auth_method);
      END IF;
    END LOOP;
    IF open_rules = 0 THEN RETURN QUERY SELECT 'ok', 'Authentication rules: network logins are by token.'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN QUERY SELECT 'skipped', 'Authentication rules: reading them needs a superuser or pg_read_all_settings.';
  END;
  IF current_setting('ssl') = 'off' THEN
    RETURN QUERY SELECT 'note', 'TLS is off on this server: every token reaches it in the clear. That is for a server on the same machine or a network you would trust with a token.';
  END IF;
  IF has_table_privilege('public', 'pg_catalog.pg_auth_members', 'SELECT') THEN
    RETURN QUERY SELECT 'problem', 'Every connection reads the role catalogs: who belongs to which group. deploy/images/postgres/sql/harden.sql hides them from ordinary connections, where the server lets an administrator change them.';
  END IF;
  IF (SELECT count(*) FROM pg_event_trigger
       WHERE evtname IN ('platform_guard_start', 'platform_guard_end') AND evtenabled IN ('O','A')) <> 2 THEN
    RETURN QUERY SELECT 'problem', 'No guard on row security: deploy/images/postgres/sql/guard.sql refuses an ordinary owner whatever would turn a table out of row security, or let writes pass by the triggers that write its history. A server that gives no superuser cannot have it.';
  END IF;
  -- A managed server: its authentication, its network rules and its configuration are its own,
  -- and it has no superuser to give. Azure names itself in the parameter its allowlist is set by.
  IF managed THEN
    RETURN QUERY SELECT 'note', 'This is Azure Database for PostgreSQL: the token validator, the authentication rules and the guard are not available here. Sign-in is a Microsoft Entra token sent as the password; see docs/operations.md.';
  END IF;
  BEGIN
    SELECT string_agg(format('%I.%I (%s)', n.nspname, c.relname, r.rolname), ', ' ORDER BY 1) INTO names
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles r ON r.oid = c.relowner
     WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('platform','information_schema') AND n.nspname !~ '^pg_'
       AND r.rolcanlogin AND NOT r.rolsuper;
    IF names IS NOT NULL THEN
      RETURN QUERY SELECT 'note', 'Owned by a person, who is not held to its row security: ' || names || '. A NOLOGIN group that owns a table owns it for its members.';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN QUERY SELECT 'skipped', 'Who owns the tables: the role catalogs are hidden from you.';
  END;
  SELECT string_agg(format('%I.%I', n.nspname, c.relname), ', ' ORDER BY 1) INTO names
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('platform','information_schema') AND n.nspname !~ '^pg_'
     AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND NOT t.tgisinternal
                        AND t.tgfoid = to_regprocedure('platform.keep_version()') AND (t.tgtype & 24) = 24
                        AND t.tgenabled IN ('O','A'));
  IF names IS NOT NULL THEN
    RETURN QUERY SELECT 'note', 'No enabled UPDATE/DELETE history trigger: ' || names || '. Tables made by platform.create_table carry one.';
  END IF;
  IF to_regclass('platform.versions_row') IS NULL THEN
    RETURN QUERY SELECT 'problem', 'platform.versions has no index on (relation, id): reading the history of one row scans the table. CREATE INDEX versions_row ON platform.versions (relation, id);';
  END IF;
  -- The layouts of a table that is gone: nobody may see them, and a dump would write their
  -- table as a bare number, which a restore reads back as some other table.
  BEGIN
    SELECT count(*)::int INTO orphan
      FROM platform.layouts l
     WHERE NOT EXISTS (SELECT FROM pg_class c WHERE c.oid = l.relation);
    IF orphan > 0 THEN
      RETURN QUERY SELECT 'problem', format('%s layouts are of a table that is gone: they are nobody''s to see, and a dump would write their table as a bare number. deploy/images/postgres/sql/guard.sql clears them when a table is dropped.', orphan);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN QUERY SELECT 'skipped', 'Layouts of a table that is gone: reading the layouts needs a right on them.';
  END;
  -- Scheduled jobs: the server preloads pg_cron unless the deployment says otherwise.
  IF coalesce(current_setting('cron.database_name', true), '') = '' THEN
    RETURN QUERY SELECT 'note', 'No pg_cron: nothing is scheduled on this server. The image preloads it unless PLATFORM_PG_CRON is 0, and deploy/images/postgres/sql/pg_cron.sql makes the extension.';
  ELSIF to_regclass('cron.job') IS NULL THEN
    RETURN QUERY SELECT 'note', format('pg_cron keeps its jobs in %s, and its extension is not installed here: no job runs until deploy/images/postgres/sql/pg_cron.sql is applied in that database.',
      current_setting('cron.database_name'));
  ELSE
    IF coalesce(current_setting('cron.enable_superuser_jobs', true), 'on') <> 'off' THEN
      RETURN QUERY SELECT 'problem', 'pg_cron lets a job run as a superuser: set cron.enable_superuser_jobs=off, which the image does.';
    END IF;
    IF coalesce(current_setting('cron.use_background_workers', true), 'off') <> 'on' THEN
      RETURN QUERY SELECT CASE WHEN managed THEN 'note' ELSE 'problem' END,
        'pg_cron opens a network connection to cron.host for every job. The image makes them background workers instead, because its rules admit tokens alone; a server of your own should do the same, and a managed server''s rules are its own to allow. Try a job and see that it runs.';
    END IF;
    BEGIN
      IF has_table_privilege('public', 'cron.job', 'SELECT') THEN
        RETURN QUERY SELECT 'problem', 'Every connection that may use the scheduler''s schema reads its tables. deploy/images/postgres/sql/pg_cron.sql takes that away, where the role that runs it owns them.';
      END IF;
      SELECT string_agg(format('%s (%s)', coalesce(j.jobname, 'unnamed'), j.username), ', ' ORDER BY 1)
        INTO names
        FROM cron.job j JOIN pg_roles r ON r.rolname = j.username
       WHERE r.rolsuper OR r.rolbypassrls;
      IF names IS NOT NULL THEN
        RETURN QUERY SELECT 'problem', 'A scheduled job runs as a role that row security does not hold: ' || names || '.';
      END IF;
      IF to_regclass('cron.job_run_details') IS NOT NULL THEN
        SELECT count(*)::int INTO runs FROM cron.job_run_details;
        IF runs > 50000 THEN
          RETURN QUERY SELECT 'note', format('cron.job_run_details holds %s runs, and grows with every run of every job: a role prunes its own with DELETE, which deploy/images/postgres/sql/pg_cron.sql grants it.', runs);
        END IF;
      END IF;
    EXCEPTION WHEN insufficient_privilege THEN
      RETURN QUERY SELECT 'skipped', 'Scheduled jobs: reading them needs a right on the cron schema, and the role catalogs to say who runs them.';
    END;
  END IF;
END $$;
SELECT * FROM pg_temp.doctor();
