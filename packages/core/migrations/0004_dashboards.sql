-- Platform 0.8.0. Run once, as the database administrator, in a database where
-- 0003_settings.sql has been applied. It raises the version the marker holds and adds the
-- dashboards: the pages a person builds out of the tables they may read, and shares with
-- whom PostgreSQL says.
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/migrations/0004_dashboards.sql
--
-- A failure rolls back the transaction. There is no down migration.
DO $$
BEGIN
  IF (SELECT version FROM platform.installation) <> '0.7.0' THEN
    RAISE EXCEPTION 'This migration upgrades an installation of 0.7.0, and this one is at %.',
      (SELECT version FROM platform.installation);
  END IF;
END $$;
SET ROLE platform_core;
ALTER TABLE platform.installation DROP CONSTRAINT installation_version_check;
UPDATE platform.installation SET version = '0.8.0';
ALTER TABLE platform.installation ADD CONSTRAINT installation_version_check
  CHECK (version = '0.8.0');

-- ---------------------------------------------------------------------------------------
-- Dashboards: the pages a person builds, and shares.
--
-- A dashboard is a named set of widgets. Each widget is drawn from one relation — a table or
-- a view — narrowed by a filter, grouped by a column and added up; nothing of what it shows
-- is kept here. The definition says which relation and which columns a widget asks of, and
-- each reader's own PostgreSQL answers, with the rows their row security lets them see. A
-- dashboard holds no statement of its maker's, and runs none on a reader's behalf.
--
-- Its access rules are PostgreSQL's own, asked of PostgreSQL's own privilege functions, so a
-- grant, a revoke or a membership change takes effect on the next statement:
--
--   * a dashboard is its maker's (created_by, stamped from session_user, never changed);
--   * a reader sees their own; the ones shared with PUBLIC or with a role they are a member
--     of, where they may read every relation and column the definition names; and every one
--     of them, as an operator;
--   * a dashboard is changed and dropped by its maker, and by an operator;
--   * sharing with nobody needs nothing, sharing with a role needs membership of it, and
--     sharing with PUBLIC or with one of the platform's own groups is an operator's. The
--     platform's own groups are everybody's, so sharing with one of them is sharing with
--     the world.
--
-- A definition is an object with a "widgets" array. A widget names its relation under a key
-- "relation", as {"schema": …, "table": …}, and names a column only as the value of a key
-- "column", at any depth — as a layout's definition does — so the columns a widget names are
-- read from it by one rule and cannot disagree with it. A relation or a column that is gone
-- or renamed is read by nobody: a dashboard that names one is its maker's and an operator's
-- alone until it is mended.
--
-- Relations are named by name, as platform.workflow_edges names what it touches: a table
-- that is renamed leaves the dashboards that named it to be mended, and nobody carries rows
-- they may not see. Roles are named by name, as every stamp is.
--
-- Row security is forced, for item_metadata's reason, and a dashboard's versions are read by
-- whoever may read the dashboard now.

-- May the caller read every relation a dashboard's widgets are of, and every column they
-- name? A name that is no relation, or no column of the relation it is named in, is read by
-- nobody, so a rename or a drop closes the dashboard rather than opening it. A widget that
-- names no column — one that counts rows — needs a right on one column of its relation,
-- which is all PostgreSQL asks of a count. And a second look, for a definition that was not
-- written by the rule: no other word or key in it is the name of a column of a relation it
-- names that the caller may not read.
CREATE FUNCTION platform.reads_dashboard(p_definition jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH widgets AS (
    SELECT w.widget,
           platform.metadata_relation(w.widget #>> '{relation,schema}',
                                      w.widget #>> '{relation,table}') AS relation
      FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(p_definition -> 'widgets') = 'array'
                  THEN p_definition -> 'widgets' ELSE '[]'::jsonb END) AS w(widget)
  )
  SELECT NOT EXISTS (
    SELECT FROM widgets w
     WHERE w.relation IS NULL
        OR NOT has_any_column_privilege(w.relation, 'SELECT')
        OR EXISTS (
          SELECT FROM jsonb_path_query(w.widget, '$.**.column') AS named
           WHERE NOT coalesce((
             SELECT has_column_privilege(w.relation, a.attnum, 'SELECT')
               FROM pg_attribute a
              WHERE a.attrelid = w.relation AND a.attname = named #>> '{}'
                AND a.attnum > 0 AND NOT a.attisdropped), false)))
    AND NOT EXISTS (
      SELECT FROM widgets w
        JOIN pg_attribute a ON a.attrelid = w.relation AND a.attnum > 0 AND NOT a.attisdropped
       WHERE NOT has_column_privilege(w.relation, a.attnum, 'SELECT')
         AND jsonb_path_exists(p_definition, '$.** ? (@ == $name || @.keyvalue().key == $name)',
                               jsonb_build_object('name', a.attname)))
$$;

-- May the caller share a dashboard so? With nobody: always. With a role: its members. With
-- PUBLIC and with one of the platform's own groups: an operator. A dashboard is of no table,
-- so no table's owner stands in for the operator, as one does for a layout's sharing.
CREATE FUNCTION platform.may_share_dashboard(p_shared_with text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_shared_with IS NULL
      OR platform.is_operator()
      OR (p_shared_with <> 'public'
          AND p_shared_with NOT IN ('platform_core', 'platform_users', 'platform_admins')
          AND platform.layout_shared(p_shared_with))
$$;

CREATE TABLE platform.dashboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  notes text,
  -- Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name.
  shared_with text,
  definition jsonb NOT NULL DEFAULT '{"widgets":[]}'::jsonb,
  CONSTRAINT dashboards_name_check CHECK (octet_length(name) BETWEEN 1 AND 128),
  CONSTRAINT dashboards_notes_check CHECK (notes IS NULL OR octet_length(notes) <= 1024),
  CONSTRAINT dashboards_shared_check CHECK (octet_length(shared_with) BETWEEN 1 AND 63),
  CONSTRAINT dashboards_definition_check CHECK (
    jsonb_typeof(definition) = 'object'
    AND coalesce(jsonb_typeof(definition -> 'widgets'), 'array') = 'array'
    AND octet_length(definition::text) <= 262144)
);
COMMENT ON TABLE platform.dashboards IS
  'The pages a person builds out of the tables they may read, and shares with whom PostgreSQL says.';
SELECT platform.keep_versions('platform.dashboards');
-- A maker's names for their dashboards are their own: no name of theirs meets anybody else's.
-- The stamp that says who made a row is added with the versions, above.
ALTER TABLE platform.dashboards ADD CONSTRAINT dashboards_name_key UNIQUE (created_by, name);
ALTER TABLE platform.dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.dashboards FORCE ROW LEVEL SECURITY;

CREATE POLICY dashboards_read ON platform.dashboards FOR SELECT TO platform_users
  USING (created_by = session_user
      OR platform.is_operator()
      OR (platform.layout_shared(shared_with) AND platform.reads_dashboard(definition)));
-- The stamp has already said who made the row when this is asked.
CREATE POLICY dashboards_insert ON platform.dashboards FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.may_share_dashboard(shared_with));
-- The check runs on the new row too: a dashboard cannot be shared with a role its writer
-- could not have shared it with, nor taken out of an operator's sight.
CREATE POLICY dashboards_update ON platform.dashboards FOR UPDATE TO platform_users
  USING (created_by = session_user OR platform.is_operator())
  WITH CHECK ((created_by = session_user OR platform.is_operator())
    AND platform.may_share_dashboard(shared_with));
CREATE POLICY dashboards_delete ON platform.dashboards FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

-- Fifty dashboards of one maker: enough for the pages a person builds, and few enough that
-- the table is not somewhere to keep data. The count is the maker's own rows.
CREATE FUNCTION platform.dashboard_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.dashboards WHERE created_by = session_user) >= 50 THEN
    RAISE EXCEPTION 'A person may keep fifty dashboards, and no more.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_dashboard_limit BEFORE INSERT ON platform.dashboards
  FOR EACH ROW EXECUTE FUNCTION platform.dashboard_limit();

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.dashboards TO platform_users;
REVOKE ALL ON FUNCTION platform.reads_dashboard(jsonb), platform.may_share_dashboard(text),
  platform.dashboard_limit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.reads_dashboard(jsonb), platform.may_share_dashboard(text),
  platform.dashboard_limit() TO platform_users;

RESET ROLE;
GRANT USAGE ON SCHEMA platform TO platform_admins;
