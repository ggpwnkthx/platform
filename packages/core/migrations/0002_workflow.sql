-- Platform 0.6.0. Run once, as the database administrator, in a database where
-- 0001_platform.sql has been applied. It raises the version the marker holds and adds the
-- workflow: what runs and what it touches, as the caller may see it; the edges a person
-- declares for a routine whose body says nothing of them; and the layouts of the graph.
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/migrations/0002_workflow.sql
--
-- A failure rolls back the transaction. There is no down migration.
DO $$
BEGIN
  IF (SELECT version FROM platform.installation) <> '0.5.1' THEN
    RAISE EXCEPTION 'This migration upgrades an installation of 0.5.1, and this one is at %.',
      (SELECT version FROM platform.installation);
  END IF;
END $$;
SET ROLE platform_core;
ALTER TABLE platform.installation DROP CONSTRAINT installation_version_check;
UPDATE platform.installation SET version = '0.6.0';
ALTER TABLE platform.installation ADD CONSTRAINT installation_version_check
  CHECK (version = '0.6.0');

-- ---------------------------------------------------------------------------------------
-- The workflow: what runs, and what it touches.
--
-- A workflow is not a thing the platform keeps: it is what PostgreSQL already holds — the
-- relations, the routines, the triggers that fire on a write, the publications, the jobs the
-- scheduler runs — read as a graph. The interface builds the nodes from the catalog it
-- already reads; these views answer what that catalog does not: which objects PostgreSQL
-- itself records as touching another, and the few kinds of object it does not list.
--
-- What PostgreSQL records is a part of the truth, and the interface draws it as the part it
-- is. It records what a view or a materialized view reads, what a trigger fires on and
-- calls, what an event trigger calls and what a publication carries. It records nothing of
-- what a routine's body reads or writes, and nothing of what a job's command does: those
-- edges are declared in platform.workflow_edges, or read from the text and drawn as such.

-- The edges PostgreSQL records, between objects the caller may see. An edge is kept where
-- the thing that does the touching — the view, the trigger, the publication — is the site's
-- own; what it touches may be the platform's, and is drawn as the platform's.
CREATE VIEW platform.catalog_workflow_edges WITH (security_invoker) AS
  -- A view or a materialized view reads the relations its definition names. PostgreSQL keeps
  -- one dependency for each column it reads, so the same pair is said more than once.
  SELECT DISTINCT 'relation'::text AS from_kind, v.schema AS from_schema, v.name AS from_name,
         'relation'::text AS to_kind, r.schema AS to_schema, r.name AS to_name,
         'reads'::text AS kind
    FROM pg_depend d
    JOIN pg_rewrite w ON w.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
    JOIN platform.catalog_relations v ON v.oid = w.ev_class
    JOIN platform.catalog_relations r
      ON r.oid = d.refobjid AND d.refclassid = 'pg_class'::regclass
   WHERE v.oid <> r.oid AND NOT v.system
  UNION ALL
  -- A trigger fires on the table it is on, and calls the function it runs. The platform's own
  -- triggers — the stamps and the history — are not a site's workflow, and are left out.
  SELECT 'trigger', c.schema, t.tgname::text, 'relation', c.schema, c.name, 'fires'
    FROM pg_trigger t JOIN platform.catalog_relations c ON c.oid = t.tgrelid
   WHERE NOT t.tgisinternal AND NOT c.system
     AND t.tgfoid NOT IN ('platform.keep_version()'::regprocedure,
                          'platform.stamp()'::regprocedure,
                          'platform.refuse_truncate()'::regprocedure)
  UNION ALL
  SELECT 'trigger', c.schema, t.tgname::text, 'routine', f.schema, f.name, 'calls'
    FROM pg_trigger t
    JOIN platform.catalog_relations c ON c.oid = t.tgrelid
    JOIN platform.catalog_routines f ON f.signature = t.tgfoid::regprocedure::text
   WHERE NOT t.tgisinternal AND NOT c.system
     AND t.tgfoid NOT IN ('platform.keep_version()'::regprocedure,
                          'platform.stamp()'::regprocedure,
                          'platform.refuse_truncate()'::regprocedure)
  UNION ALL
  -- A publication carries the tables it is of, and every table of the schemas it is of.
  SELECT 'publication', NULL, p.pubname::text, 'relation', n.nspname::text, c.relname::text,
         'publishes'
    FROM pg_publication p
    JOIN pg_publication_rel pr ON pr.prpubid = p.oid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
  UNION ALL
  SELECT 'publication', NULL, p.pubname::text, 'relation', n.nspname::text, c.relname::text,
         'publishes'
    FROM pg_publication p
    JOIN pg_publication_namespace pn ON pn.pnpubid = p.oid
    JOIN pg_namespace n ON n.oid = pn.pnnspid
    JOIN pg_class c ON c.relnamespace = n.oid AND c.relkind IN ('r', 'p')
   WHERE p.puballtables
  UNION ALL
  -- An event trigger calls the function it runs.
  SELECT 'event trigger', NULL, e.evtname::text, 'routine', f.schema, f.name, 'calls'
    FROM pg_event_trigger e
    JOIN platform.catalog_routines f ON f.signature = e.evtfoid::regprocedure::text;

-- The publications: what each carries, and of how many tables.
CREATE VIEW platform.catalog_publications WITH (security_invoker) AS
  SELECT p.pubname::text AS name, pg_get_userbyid(p.pubowner)::text AS owner,
         p.puballtables, p.pubinsert, p.pubupdate, p.pubdelete, p.pubtruncate,
         (SELECT count(*)::int FROM pg_publication_rel pr WHERE pr.prpubid = p.oid) AS tables
    FROM pg_publication p;

-- The subscriptions. PostgreSQL reads them as a superuser alone, so this is empty for
-- everyone else, and the interface says that a subscription may be there and not shown.
CREATE VIEW platform.catalog_subscriptions WITH (security_invoker) AS
  SELECT s.subname::text AS name, pg_get_userbyid(s.subowner)::text AS owner,
         s.subenabled AS enabled, s.subpublications::text[] AS publications
    FROM pg_subscription s;

-- The event triggers: what each is of, whether it is enabled, and the function it calls.
CREATE VIEW platform.catalog_event_triggers WITH (security_invoker) AS
  SELECT e.evtname::text AS name, e.evtevent::text AS event, e.evtenabled <> 'D' AS enabled,
         e.evtfoid::regprocedure::text AS function, pg_get_userbyid(e.evtowner)::text AS owner
    FROM pg_event_trigger e;

-- The foreign tables, and the server each is of.
CREATE VIEW platform.catalog_foreign_tables WITH (security_invoker) AS
  SELECT s.name AS schema, c.relname::text AS name, srv.srvname::text AS server,
         pg_get_userbyid(c.relowner)::text AS owner
    FROM pg_class c
    JOIN platform.catalog_schemas s ON s.oid = c.relnamespace
    JOIN pg_foreign_table ft ON ft.ftrelid = c.oid
    JOIN pg_foreign_server srv ON srv.oid = ft.ftserver;

-- ---------------------------------------------------------------------------------------
-- Declared edges: what a routine reads, writes or calls, said by a person.
--
-- PostgreSQL keeps no dependency for a routine's body, so what it touches is either read
-- from the text — which cannot see dynamic SQL, and cannot tell a read from a write — or
-- declared. A declaration is a row here: the routine, what it touches, and how. It is
-- shown like an edge PostgreSQL records, because a person said it and stands behind it.
--
-- A routine and a target are named as text, not as regprocedure and regclass: a routine
-- that is dropped takes nothing with it, and a declaration of what is gone reads as nothing.
-- The names are resolved when a row is read, and a reader sees a row only where they may
-- see both ends: their own right on the routine, and on what it touches.

-- May the caller see this object of a workflow? A relation by any right on it, as the
-- catalog shows a table; a routine by the right to run it. A name in a schema the caller may
-- not use is not theirs to see, and is answered so rather than refused: a row that mentions
-- it is hidden from them, and not a reason to fail the read.
CREATE FUNCTION platform.sees_workflow_object(p_kind text, p_name text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_kind = 'relation' THEN
    RETURN coalesce(platform.has_item_right(to_regclass(p_name)::oid), false);
  ELSIF p_kind = 'routine' THEN
    RETURN to_regprocedure(p_name) IS NOT NULL
       AND has_function_privilege(to_regprocedure(p_name), 'EXECUTE');
  END IF;
  RETURN false;
EXCEPTION WHEN insufficient_privilege THEN
  RETURN false;
END $$;

CREATE TABLE platform.workflow_edges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The routine whose body says nothing of what it touches: its signature, as regprocedure
  -- writes it, such as campaigns.refresh().
  routine text NOT NULL,
  target_kind text NOT NULL CONSTRAINT workflow_edges_target_kind_check
    CHECK (target_kind IN ('relation', 'routine')),
  -- 'schema.name' for a relation, and a signature for a routine.
  target text NOT NULL,
  kind text NOT NULL CONSTRAINT workflow_edges_kind_check CHECK (kind IN ('reads', 'writes', 'calls')),
  note text,
  CONSTRAINT workflow_edges_name_check CHECK (octet_length(routine) BETWEEN 1 AND 256
    AND octet_length(target) BETWEEN 1 AND 256),
  CONSTRAINT workflow_edges_note_check CHECK (note IS NULL OR octet_length(note) <= 1024),
  -- One declaration of how one routine touches one thing.
  CONSTRAINT workflow_edges_key UNIQUE (routine, target_kind, target, kind)
);
COMMENT ON TABLE platform.workflow_edges IS
  'What a routine reads, writes or calls, said by a person: PostgreSQL records no dependency for a body.';
SELECT platform.keep_versions('platform.workflow_edges');
ALTER TABLE platform.workflow_edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.workflow_edges FORCE ROW LEVEL SECURITY;

CREATE POLICY workflow_edges_read ON platform.workflow_edges FOR SELECT TO platform_users
  USING (platform.sees_workflow_object('routine', routine)
     AND platform.sees_workflow_object(target_kind, target));
CREATE POLICY workflow_edges_insert ON platform.workflow_edges FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user
    AND platform.sees_workflow_object('routine', routine)
    AND platform.sees_workflow_object(target_kind, target));
-- A declaration is changed and dropped by the one who made it, and by an operator.
CREATE POLICY workflow_edges_update ON platform.workflow_edges FOR UPDATE TO platform_users
  USING (created_by = session_user OR platform.is_operator())
  WITH CHECK ((created_by = session_user OR platform.is_operator())
    AND platform.sees_workflow_object('routine', routine)
    AND platform.sees_workflow_object(target_kind, target));
CREATE POLICY workflow_edges_delete ON platform.workflow_edges FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

-- ---------------------------------------------------------------------------------------
-- Workflow layouts: the named ways the graph is drawn.
--
-- A layout is where the nodes sit, which of them are folded away, and what the page shows:
-- a definition of the reader's own, kept the way a table's layouts are. It is of the
-- database, not of a relation, so it names no table. Sharing follows the same rules as a
-- table's layouts, with the operator where the table's owner stands: sharing with PUBLIC,
-- with one of the platform's own groups, and publishing a default, are an operator's.

CREATE FUNCTION platform.may_share_workflow_layout(p_shared_with text, p_default boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_shared_with IS NULL AND NOT p_default
      OR platform.is_operator()
      OR (NOT p_default AND p_shared_with <> 'public'
          AND p_shared_with NOT IN ('platform_core', 'platform_users', 'platform_admins')
          AND platform.layout_shared(p_shared_with))
$$;

CREATE TABLE platform.workflow_layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  -- Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name.
  shared_with text,
  is_default boolean NOT NULL DEFAULT false,
  definition jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT workflow_layouts_name_check CHECK (octet_length(name) BETWEEN 1 AND 128),
  CONSTRAINT workflow_layouts_shared_check CHECK (octet_length(shared_with) BETWEEN 1 AND 63),
  CONSTRAINT workflow_layouts_definition_check CHECK (
    jsonb_typeof(definition) = 'object' AND octet_length(definition::text) <= 262144),
  -- A default nobody else sees is no default.
  CONSTRAINT workflow_layouts_default_check CHECK (NOT is_default OR shared_with IS NOT NULL)
);
COMMENT ON TABLE platform.workflow_layouts IS
  'The named ways the workflow graph is drawn: where its nodes sit and what the page shows.';
SELECT platform.keep_versions('platform.workflow_layouts');
-- A maker's names for the workflow are their own: no name of theirs meets anybody else's.
-- The stamp that says who made a row is added with the versions, above.
ALTER TABLE platform.workflow_layouts ADD CONSTRAINT workflow_layouts_name_key
  UNIQUE (created_by, name);
-- One default for each of those a layout is shared with.
CREATE UNIQUE INDEX workflow_layouts_default ON platform.workflow_layouts (shared_with)
  WHERE is_default;
ALTER TABLE platform.workflow_layouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.workflow_layouts FORCE ROW LEVEL SECURITY;

CREATE POLICY workflow_layouts_read ON platform.workflow_layouts FOR SELECT TO platform_users
  USING (created_by = session_user
      OR platform.is_operator()
      OR platform.layout_shared(shared_with));
CREATE POLICY workflow_layouts_insert ON platform.workflow_layouts FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user
    AND platform.may_share_workflow_layout(shared_with, is_default));
CREATE POLICY workflow_layouts_update ON platform.workflow_layouts FOR UPDATE TO platform_users
  USING (created_by = session_user OR platform.is_operator())
  WITH CHECK ((created_by = session_user OR platform.is_operator())
    AND platform.may_share_workflow_layout(shared_with, is_default));
CREATE POLICY workflow_layouts_delete ON platform.workflow_layouts FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

-- Twenty layouts of one maker: enough for a graph read many ways, and few enough that the
-- list of them is a list.
CREATE FUNCTION platform.workflow_layout_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.workflow_layouts WHERE created_by = session_user) >= 20 THEN
    RAISE EXCEPTION 'The workflow may hold twenty layouts of one maker, and no more.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_workflow_layout_limit BEFORE INSERT ON platform.workflow_layouts
  FOR EACH ROW EXECUTE FUNCTION platform.workflow_layout_limit();

GRANT SELECT ON platform.catalog_workflow_edges, platform.catalog_publications,
  platform.catalog_subscriptions, platform.catalog_event_triggers,
  platform.catalog_foreign_tables TO platform_users;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.workflow_edges, platform.workflow_layouts
  TO platform_users;
REVOKE ALL ON FUNCTION platform.sees_workflow_object(text, text),
  platform.may_share_workflow_layout(text, boolean), platform.workflow_layout_limit()
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.sees_workflow_object(text, text),
  platform.may_share_workflow_layout(text, boolean), platform.workflow_layout_limit()
  TO platform_users;

RESET ROLE;
GRANT USAGE ON SCHEMA platform TO platform_admins;
