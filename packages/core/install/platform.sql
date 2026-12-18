-- PostgreSQL 18+. Run once, as the database administrator, in a NEW database.
-- Installs Platform 0.10.0 in a dedicated empty database.
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/install/platform.sql
--
-- A failure rolls back the transaction. There is no down migration.
--
-- Everything the platform keeps in a database is made here, in the order it depends on
-- itself: the reserved roles; the platform's own schema, with its marker, the versions every
-- row keeps and the functions that make a table; the answers it gives about the caller's own
-- roles; the tenants a deployment's rows are held apart in; metadata, with the rules it is
-- read and written by; the workflow, with the edges a person declares and the layouts of the
-- graph; the settings a person has chosen for themself; the dashboards, the pages a person
-- builds and shares; and the jobs, the work a process outside PostgreSQL claims and does.
--
-- Nothing here grants a person anything: identity, rights and row security are PostgreSQL's
-- own, and the platform's functions run with the caller's privileges unless they say why not.
DO $$
BEGIN
  -- People sign in with tokens, which PostgreSQL can check from version 18.
  IF current_setting('server_version_num')::int < 180000 THEN
    RAISE EXCEPTION 'PostgreSQL 18 or newer is required';
  END IF;
  IF to_regnamespace('platform') IS NOT NULL THEN
    RAISE EXCEPTION 'Existing platform schema found. Install in a dedicated empty database.';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='platform_core') THEN
    CREATE ROLE platform_core NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='platform_users') THEN
    CREATE ROLE platform_users NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  -- The group that keeps the raw role catalogs, for the operators who administer roles.
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='platform_admins') THEN
    CREATE ROLE platform_admins NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('platform_core','platform_users','platform_admins')
    AND (rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Reserved platform roles must be unprivileged NOLOGIN groups';
  END IF;
  EXECUTE format('GRANT platform_core TO %I', current_user);
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO platform_users', current_database());
  EXECUTE format('GRANT CREATE ON DATABASE %I TO platform_core', current_database());
END $$;
-- PostgreSQL's temporal keys (WITHOUT OVERLAPS) index the key's plain columns with GiST, which
-- this contrib module teaches the plain types. It is trusted, and ships with PostgreSQL.
CREATE EXTENSION IF NOT EXISTS btree_gist;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
-- SET ROLE, not SET LOCAL: the installer may run this file through psql, where each statement is its
-- own transaction and a local setting would not survive it.
SET ROLE platform_core;
CREATE SCHEMA platform AUTHORIZATION platform_core;
REVOKE ALL ON SCHEMA platform FROM PUBLIC;
GRANT USAGE ON SCHEMA platform TO platform_users;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- The marker: the one version this database holds. The interface and the operator's tools
-- are built for one version, and refuse an installation of another.
CREATE TABLE platform.installation (
  version text PRIMARY KEY CONSTRAINT installation_version_check CHECK (version = '0.10.0'),
  installed_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform.installation VALUES ('0.10.0', now());
GRANT SELECT ON platform.installation TO platform_users;

-- Versions: every row keeps the versions it had. PostgreSQL has no system time of its own (its
-- manual suggests a trigger), so a trigger keeps each version a write ends, here, and
-- PostgreSQL's own temporal key holds the history together: a row's versions never overlap in
-- time, and none is empty. The row as it is now is in its table; this holds what it was.
CREATE TABLE platform.versions (
  -- regclass is dumped by name. The trigger's key distinguishes a dropped table from a
  -- different table that later acquires its numeric OID.
  relation regclass NOT NULL,
  table_key uuid NOT NULL,
  id uuid NOT NULL,
  -- When this version was the row: from the write that made it to the write that ended it.
  period tstzrange NOT NULL,
  version bigint NOT NULL,
  ended_by text NOT NULL,
  ended_how text NOT NULL CONSTRAINT versions_ended_check CHECK (ended_how IN ('UPDATE', 'DELETE')),
  transaction_id bigint NOT NULL DEFAULT txid_current(),
  data jsonb NOT NULL,
  PRIMARY KEY (table_key, id, period WITHOUT OVERLAPS)
);
CREATE INDEX versions_ended ON platform.versions (relation, upper(period));
-- The versions of one row, as platform.row_versions is asked for them: by the table and the
-- row's key, which the key above does not lead with.
CREATE INDEX versions_row ON platform.versions (relation, id);
-- Nobody reads this table but through platform.row_versions, below.
ALTER TABLE platform.versions ENABLE ROW LEVEL SECURITY;

-- A kept row, as the reader may read it: the columns they hold SELECT on, in the table the
-- row was in, and no others. Owning the schema is not a right on a column: a column that is
-- withheld from a reader in the table is withheld from them in its history too. The
-- table is the one the row was logged from, by its OID: a table that has been dropped has no
-- columns anybody may read, and another table given its name is another table. A column that
-- has been dropped or renamed is not a column of it any more, and is not shown.
CREATE FUNCTION platform.readable_row(p_relation oid, p_row jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_row IS NOT NULL THEN coalesce((
    SELECT jsonb_object_agg(e.key, e.value)
      FROM jsonb_each(p_row) e
      JOIN pg_attribute a ON a.attrelid = p_relation AND a.attname = e.key
       AND a.attnum > 0 AND NOT a.attisdropped
     WHERE has_column_privilege(session_user, p_relation, a.attnum, 'SELECT')
  ), '{}'::jsonb) END
$$;
GRANT EXECUTE ON FUNCTION platform.readable_row(oid, jsonb) TO platform_users;

-- Whether the reader may read a row of a table now. It is asked of the table itself, as the
-- reader, so the table's row security and the reader's right on its key decide, and nothing
-- the platform says.
CREATE FUNCTION platform.sees_row(p_relation oid, p_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  key smallint;
  found boolean;
BEGIN
  SELECT a.attnum INTO key FROM pg_attribute a
   WHERE a.attrelid = p_relation AND a.attname = 'id' AND NOT a.attisdropped
     AND a.atttypid = 'uuid'::regtype;
  IF key IS NULL
     OR NOT coalesce(has_schema_privilege(
          (SELECT relnamespace FROM pg_class WHERE oid = p_relation), 'USAGE'), false)
     OR NOT coalesce(has_column_privilege(p_relation, key, 'SELECT'), false) THEN
    RETURN false;
  END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE id = $1)', p_relation::regclass)
    INTO found USING p_id;
  RETURN found;
END $$;

CREATE FUNCTION platform.stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.created_at := statement_timestamp();
    NEW.created_by := session_user;
    NEW.version := 1;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'id is immutable' USING ERRCODE='23514';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.version := OLD.version+1;
    -- A version lasts while it is the row: never no time at all, so its period is never empty.
    NEW.updated_at := greatest(statement_timestamp(), OLD.updated_at + interval '1 microsecond');
    NEW.updated_by := session_user;
    RETURN NEW;
  END IF;
  NEW.updated_at := statement_timestamp();
  NEW.updated_by := session_user;
  RETURN NEW;
END $$;

-- The ONLY elevated function a write runs: it keeps the version the write ended, from the
-- trigger's own OLD and NEW. It takes nothing from a caller, and cannot be called as a function.
CREATE FUNCTION platform.keep_version() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO platform.versions (relation, table_key, id, period, version, ended_by, ended_how, data)
  VALUES (TG_RELID, TG_ARGV[0]::uuid, OLD.id,
          tstzrange(OLD.updated_at, CASE TG_OP WHEN 'UPDATE' THEN NEW.updated_at
            ELSE greatest(statement_timestamp(), OLD.updated_at + interval '1 microsecond') END),
          OLD.version, session_user, TG_OP, to_jsonb(OLD));
  RETURN NULL;
END $$;

-- The versions a reader may read: those of the rows they may read now, and every version of
-- a table they own, deleted rows' too; each cut to the columns they may read. It reads the
-- versions with its owner's rights, and asks the rest as the reader. A barrier, so that
-- nothing the reader writes into a query is run on a version before that rule has passed it.
CREATE VIEW platform.row_versions WITH (security_barrier) AS
  SELECT v.relation::oid AS relation, n.nspname::text AS schema_name, c.relname::text AS table_name, v.id,
         lower(v.period) AS since, upper(v.period) AS until, v.version, v.ended_by, v.ended_how,
         v.transaction_id, platform.readable_row(v.relation, v.data) AS data
    FROM platform.versions v
    JOIN pg_class c ON c.oid = v.relation
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE EXISTS (
     SELECT 1 FROM pg_trigger t
      WHERE t.tgrelid = c.oid AND t.tgfoid = 'platform.keep_version()'::regprocedure
        AND t.tgargs = convert_to(v.table_key::text, 'UTF8') || decode('00', 'hex')
   )
     AND (pg_has_role(session_user, c.relowner, 'USAGE') OR platform.sees_row(v.relation, v.id));
GRANT SELECT ON platform.row_versions TO platform_users;

-- TRUNCATE ends rows without a row trigger, so it would end them without their versions.
CREATE FUNCTION platform.refuse_truncate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'TRUNCATE would end the rows of %.% without keeping their versions.',
    TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = '0A000', HINT = 'Delete the rows instead: each keeps its last version.';
END $$;

-- Any table keeps versions once it has a unique uuid id: this gives it the stamp it lacks and
-- the triggers. Run by the table's owner, with the owner's privileges, as everything here is.
CREATE FUNCTION platform.keep_versions(p_table regclass) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  table_key uuid;
  history_trigger name;
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_attribute a JOIN pg_index i ON i.indrelid = a.attrelid
     WHERE a.attrelid = p_table AND a.attname = 'id' AND NOT a.attisdropped
       AND a.atttypid = 'uuid'::regtype AND i.indisunique AND i.indnatts = 1
       AND i.indkey[0] = a.attnum AND i.indpred IS NULL) THEN
    RAISE EXCEPTION '% has no unique uuid id, so its versions could not be told apart.', p_table
      USING ERRCODE = '42P16', HINT = 'Give it an id uuid primary key first.';
  END IF;
  EXECUTE format('ALTER TABLE %s
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    ADD COLUMN IF NOT EXISTS created_by text NOT NULL DEFAULT session_user,
    ADD COLUMN IF NOT EXISTS updated_by text NOT NULL DEFAULT session_user,
    ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 1', p_table);
  EXECUTE format('CREATE OR REPLACE TRIGGER platform_stamp BEFORE INSERT OR UPDATE ON %s
    FOR EACH ROW EXECUTE FUNCTION platform.stamp()', p_table);
  SELECT t.tgname, convert_from(substring(t.tgargs FROM 1 FOR 36), 'UTF8')::uuid
    INTO history_trigger, table_key
    FROM pg_trigger t
   WHERE t.tgrelid = p_table AND NOT t.tgisinternal
     AND t.tgfoid = 'platform.keep_version()'::regprocedure AND t.tgnargs = 1
   ORDER BY (t.tgname = 'platform_versions') DESC, t.oid LIMIT 1;
  EXECUTE format('CREATE OR REPLACE TRIGGER %I AFTER UPDATE OR DELETE ON %s
    FOR EACH ROW EXECUTE FUNCTION platform.keep_version(%L)',
    coalesce(history_trigger, 'platform_versions'), p_table,
    coalesce(table_key, gen_random_uuid()));
  EXECUTE format('CREATE OR REPLACE TRIGGER platform_versions_truncate BEFORE TRUNCATE ON %s
    FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_truncate()', p_table);
END $$;

-- All modeling executes with the caller's privileges. No privileged schema connection exists.
CREATE FUNCTION platform.create_table(schema_name text, table_name text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF octet_length(schema_name)>63 OR octet_length(table_name)>63 OR schema_name='' OR table_name='' THEN
    RAISE EXCEPTION 'Invalid identifier length' USING ERRCODE='22023';
  END IF;
  IF schema_name IN ('platform','information_schema') OR schema_name LIKE 'pg\_%' ESCAPE '\' THEN
    RAISE EXCEPTION 'Reserved schema' USING ERRCODE='22023';
  END IF;
  EXECUTE format('CREATE TABLE %I.%I (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    created_by text NOT NULL DEFAULT session_user,
    updated_by text NOT NULL DEFAULT session_user,
    version bigint NOT NULL DEFAULT 1
  )',schema_name,table_name);
  -- New tables start with RLS enabled and no policies: owners administer, everyone else denied.
  EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',schema_name,table_name);
  -- Every table keeps its versions from its first row.
  PERFORM platform.keep_versions(format('%I.%I',schema_name,table_name)::regclass);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA platform FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stamp(),platform.keep_version(),platform.refuse_truncate(),
  platform.keep_versions(regclass),platform.create_table(text,text),
  platform.readable_row(oid,jsonb),platform.sees_row(oid,uuid) TO platform_users;

-- ---------------------------------------------------------------------------------------
-- The caller's own roles and memberships.
--
-- PostgreSQL publishes the role catalogs to every connected user: pg_auth_members says who
-- belongs to which group, and pg_roles says which role is privileged. The platform answers
-- for itself, with a filtered view of the caller's own roles and memberships, and with the
-- questions its own operator tools need to ask.
--
-- The catalogs themselves are PostgreSQL's, and their access rules are the cluster
-- superuser's to change: hiding them from psql is a separate, explicit step,
-- `bun run cli harden <deployment>`. This file touches only this database.

-- An operator is a superuser, or a member of a group that administers roles: the installer
-- through platform_core, and every administrator through platform_admins.
CREATE FUNCTION platform.is_operator() RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM pg_roles me WHERE me.rolname = session_user AND me.rolsuper)
      OR EXISTS (SELECT 1 FROM pg_roles g
                  WHERE g.rolname IN ('platform_core','platform_admins')
                    AND pg_has_role(session_user, g.oid, 'MEMBER'))
$$;

-- The roles a caller may use: their own, and the groups they belong to. An operator, who can
-- grant any role to anyone, sees them all.
CREATE FUNCTION platform.visible_roles() RETURNS TABLE(
  name text, login boolean, inherit boolean,
  create_role boolean, bypass_rls boolean, superuser boolean, connection_limit integer)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp STABLE AS $$
  SELECT r.rolname::text, r.rolcanlogin, r.rolinherit, r.rolcreaterole, r.rolbypassrls, r.rolsuper,
         r.rolconnlimit
    FROM pg_roles r
   WHERE platform.is_operator() OR pg_has_role(session_user, r.oid, 'MEMBER')
   ORDER BY r.rolname
$$;

-- The memberships a caller may see: their own, or every one of them for an operator.
CREATE FUNCTION platform.visible_memberships() RETURNS TABLE(
  role text, member text, admin_option boolean, inherit_option boolean, set_option boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp STABLE AS $$
  SELECT pg_get_userbyid(m.roleid)::text, pg_get_userbyid(m.member)::text,
         m.admin_option, m.inherit_option, m.set_option
    FROM pg_auth_members m
   WHERE platform.is_operator()
      OR m.member = (SELECT oid FROM pg_roles WHERE rolname = session_user)
   ORDER BY 1, 2
$$;


-- ---------------------------------------------------------------------------------------
-- Tenants: the parts a deployment's rows are held apart in.
--
-- A tenant is a group role, and a row that names it. The role says who is in the tenant; the
-- row says where the tenant sits, for a tenant may have a parent, and a reader of a parent
-- reads its sub-tenants. What a tenant holds is the site's own: its rows are in the site's
-- schemas, and each of those tables says whose rows it holds in a policy of its own, which
-- asks the one question this file answers —
--
--   CREATE POLICY tenant ON shop.orders
--     USING (tenant_id IN (SELECT id FROM platform.reader_tenants()))
--     WITH CHECK (tenant_id IN (SELECT id FROM platform.reader_tenants()));
--
-- A table whose rows belong to more than one tenant keeps a link table and asks the same
-- question of it; a table that holds no tenant of its own is seen through the row it points
-- at, as any other policy does. So tenancy is said once, here, and asked everywhere.
--
-- The rules are PostgreSQL's own:
--
--   * a tenant's group must exist, must be a group that cannot sign in, must not be one of
--     the platform's own groups, and must not be tied to another tenant's group: a grant
--     between two tenants' groups would carry one tenant's members into the other's rows,
--     and the row's parent_id says who is under whom without that;
--   * the tree is a tree: a tenant is neither its own parent nor its own ancestor;
--   * a reader sees the tenants whose group they are a member of, and the sub-tenants of
--     those: platform.reader_tenants() walks the memberships PostgreSQL keeps, and then the
--     tree the rows make. An operator, who may grant any role to anyone, sees them all;
--   * a tenant is made, changed and taken away by an operator alone. Who is in a tenant is
--     a GRANT, which PostgreSQL keeps and the Roles page makes.
--
-- Row security is forced, so the owner of the table reads and writes by the same rules as
-- everyone else. The one exception is the owner's own policy, which gives the functions that
-- answer for a caller — platform.reader_tenants() and the check below — every row, as an
-- owner that is not held to a policy would be.

CREATE TABLE platform.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL UNIQUE,
  role name NOT NULL UNIQUE
    CONSTRAINT tenants_role_check CHECK (role::text ~ '^[a-z_][a-z0-9_]*$'),
  parent_id uuid REFERENCES platform.tenants ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  created_by text NOT NULL DEFAULT session_user,
  updated_by text NOT NULL DEFAULT session_user,
  version bigint NOT NULL DEFAULT 1,
  CONSTRAINT tenants_title_check CHECK (octet_length(title) BETWEEN 1 AND 128),
  CONSTRAINT tenants_notes_check CHECK (notes IS NULL OR octet_length(notes) <= 1024)
);
COMMENT ON TABLE platform.tenants IS
  'The parts a deployment''s rows are held apart in: each names the group whose members hold it, and the tenant above it.';
COMMENT ON COLUMN platform.tenants.role IS 'The group role whose members belong to the tenant.';
COMMENT ON COLUMN platform.tenants.parent_id IS 'The tenant above this one: a parent sees its sub-tenants.';
CREATE INDEX tenants_parent ON platform.tenants (parent_id);
SELECT platform.keep_versions('platform.tenants');
ALTER TABLE platform.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.tenants FORCE ROW LEVEL SECURITY;

-- What a tenant's group may not be. It is asked with the owner's rights, so that a tenant is
-- checked against every other tenant and not only the ones its writer may see.
CREATE FUNCTION platform.check_tenant_role() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'A tenant cannot be its own parent.' USING ERRCODE = '23514';
  END IF;
  IF to_regrole(quote_ident(NEW.role::text)) IS NULL THEN
    RAISE EXCEPTION 'The tenant needs the group role %.', NEW.role
      USING ERRCODE = '23514', HINT = 'Create it first: CREATE ROLE ' || NEW.role || ' NOLOGIN.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = NEW.role::text AND NOT rolcanlogin) THEN
    RAISE EXCEPTION 'The tenant role % must be a group that cannot sign in.', NEW.role
      USING ERRCODE = '23514';
  END IF;
  IF NEW.role::text IN ('platform_core', 'platform_users', 'platform_admins') THEN
    RAISE EXCEPTION 'The role % is one of the platform''s own: every member of it would hold this tenant.', NEW.role
      USING ERRCODE = '23514', HINT = 'Give the tenant a group of its own.';
  END IF;
  -- Two tenants' groups may not be tied to one another: a grant between them would carry
  -- one tenant's members into the other tenant's rows, and the table's parent_id says who
  -- is under whom without that.
  IF EXISTS (
    SELECT 1
      FROM pg_auth_members m
      JOIN platform.tenants other ON other.role::text = (SELECT rolname FROM pg_roles WHERE oid = m.member)
     WHERE m.roleid = to_regrole(quote_ident(NEW.role::text)) AND other.id <> NEW.id
  ) OR EXISTS (
    SELECT 1
      FROM pg_auth_members m
      JOIN platform.tenants other ON other.role::text = (SELECT rolname FROM pg_roles WHERE oid = m.roleid)
     WHERE m.member = to_regrole(quote_ident(NEW.role::text)) AND other.id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'The group % is tied to another tenant''s group: it would carry one tenant''s members into the other''s rows.', NEW.role
      USING ERRCODE = '23514', HINT = 'Say who is under whom with parent_id, not with a grant.';
  END IF;
  -- The tree is a tree: a tenant may not sit under itself.
  IF NEW.parent_id IS NOT NULL AND EXISTS (
    WITH RECURSIVE up AS (
      SELECT t.id, t.parent_id FROM platform.tenants t WHERE t.id = NEW.parent_id
      UNION
      SELECT p.id, p.parent_id FROM platform.tenants p JOIN up ON p.id = up.parent_id
    ) SELECT 1 FROM up WHERE id = NEW.id) THEN
    RAISE EXCEPTION 'A tenant cannot be its own ancestor: it already sits under this one.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tenant_role BEFORE INSERT OR UPDATE OF role, parent_id ON platform.tenants
  FOR EACH ROW EXECUTE FUNCTION platform.check_tenant_role();

-- The tenants a reader may see: the ones whose role they are a member of, and the sub-tenants
-- of those. The tree is the table's own parent_id, so one place says who is under whom, and
-- every rule asks this one question. A tenant's group belongs to that tenant alone: it is
-- never a road to another tenant, so a grant between two tenants' groups carries nobody
-- anywhere.
CREATE FUNCTION platform.reader_tenants() RETURNS TABLE (id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH RECURSIVE held AS (
    -- The groups the reader is in, followed through the groups that are not a tenant's own.
    SELECT r.oid AS role_id
      FROM pg_roles r
     WHERE r.rolname = session_user
    UNION
    SELECT m.roleid
      FROM pg_auth_members m
      JOIN held h ON m.member = h.role_id
     WHERE NOT EXISTS (SELECT 1 FROM platform.tenants t
                        WHERE t.role::text = (SELECT rolname FROM pg_roles WHERE oid = h.role_id))
  ), tree AS (
    -- The tenants whose group the reader holds, and the sub-tenants of those.
    SELECT t.id AS tenant_id, t.parent_id
      FROM platform.tenants t
     WHERE t.role::text IN (SELECT rolname FROM pg_roles WHERE oid IN (SELECT role_id FROM held))
    UNION
    SELECT child.id, child.parent_id
      FROM platform.tenants child JOIN tree ON child.parent_id = tree.tenant_id
  )
  SELECT tree.tenant_id FROM tree
  UNION
  -- An operator may grant any role to anyone, and sees them all.
  SELECT t.id FROM platform.tenants t WHERE platform.is_operator()
$$;
COMMENT ON FUNCTION platform.reader_tenants() IS
  'The tenants a reader may see: the ones whose group they are a member of, and their sub-tenants.';

-- The owner's own policy: the functions that answer for a caller read this table with the
-- owner's rights, and are given every row.
CREATE POLICY tenants_owner ON platform.tenants FOR ALL TO platform_core
  USING (true) WITH CHECK (true);
CREATE POLICY tenants_read ON platform.tenants FOR SELECT TO platform_users
  USING (id IN (SELECT id FROM platform.reader_tenants()));
CREATE POLICY tenants_write ON platform.tenants FOR ALL TO platform_users
  USING (platform.is_operator())
  WITH CHECK (platform.is_operator());

-- The way down the tenants: a parent, and the sub-tenants under it.
--
-- The walk starts at every tenant the reader may see whose own parent they may not see, and
-- at every tenant with no parent at all. A reader who may see only a sub-tenant still gets a
-- path, rooted at what they may see: the parent's title is not disclosed to them, and the
-- path stops where their sight stops.
CREATE VIEW platform.tenant_paths WITH (security_invoker) AS
  WITH RECURSIVE up AS (
    SELECT t.id, t.title, t.parent_id, t.title::text AS path
      FROM platform.tenants t
     WHERE t.parent_id IS NULL
        OR NOT EXISTS (SELECT 1 FROM platform.tenants p WHERE p.id = t.parent_id)
    UNION ALL
    SELECT t.id, t.title, t.parent_id, up.path || ' / ' || t.title
      FROM platform.tenants t JOIN up ON t.parent_id = up.id)
  SELECT id, title, path FROM up;
COMMENT ON VIEW platform.tenant_paths IS
  'Each tenant the reader may see, under the tenants above it.';

-- Who is in which tenant: the membership PostgreSQL keeps. A reader sees the tenants they
-- may see and the memberships they may see; an operator sees them all. The membership itself
-- is PostgreSQL's, not a row here: it is a GRANT.
CREATE VIEW platform.tenant_members WITH (security_invoker) AS
  SELECT t.title AS tenant, t.role::text AS group_role, m.member, m.admin_option
    FROM platform.tenants t
    JOIN platform.visible_memberships() m ON m.role = t.role::text;
COMMENT ON VIEW platform.tenant_members IS
  'The people and groups in each tenant: the memberships PostgreSQL keeps.';

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.tenants TO platform_users;
-- A site's tables point at this one: REFERENCES lets them name it. It is not a right on the rows.
GRANT REFERENCES ON platform.tenants TO platform_users;
GRANT SELECT ON platform.tenant_paths, platform.tenant_members TO platform_users;
REVOKE ALL ON FUNCTION platform.reader_tenants(), platform.check_tenant_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.reader_tenants() TO platform_users;

-- ---------------------------------------------------------------------------------------
-- Metadata.
--
-- Metadata describes an item rather than holding its rows: what a schema is for, how
-- a table should be read, who answers for it, what a column holds. It is kept in one
-- table of the platform's own — `platform.item_metadata` — because it describes every
-- schema at once: a row names the schema it is about, and the table or the column
-- in it.
--
-- Its access rules are PostgreSQL's own, asked of PostgreSQL's own privilege functions, so a
-- grant, a revoke or a membership change takes effect on the next statement:
--
--   * a reader sees the metadata of the items they may reach: a schema they may use, a
--     table they hold a right on, a column they hold a right on;
--   * only the owner of an item may change its metadata: the schema's owner for the
--     schema, the table's owner for a table and its columns.
--
-- Both rules are row security policies on the table. Nothing in the application
-- decides them, and a row the caller may not reach is not merely hidden: PostgreSQL does
-- not return it at all. A row that names a schema, a table or a column that has been
-- dropped is unreachable in the same way, and the metadata of a column is as private as the
-- column: a reader who may not read a column never learns what it is called.
--
-- Row security is forced on the table, so its owner is held to the same rules as
-- everyone else: a member of platform_core reads and writes the metadata of the items they
-- may reach, and no more. It keeps its versions as every table does, and a version is read
-- by whoever may read its row now.
--
-- A row names its item by name, so a schema, a table or a column that is renamed by
-- hand leaves its metadata behind, as unreachable as that of an item that was dropped: the old
-- name owns nothing, so nobody the policies bind can carry the rows across afterwards. The
-- interface carries them in the rename's own transaction: the rows are deleted under the old
-- name before the rename, and written again under the new one after it.

-- Any right on a table: on the table, or on one of its columns. A reader who
-- holds a single column may read the table's metadata.
CREATE FUNCTION platform.has_item_right(p_oid oid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_oid IS NOT NULL AND (
    has_table_privilege(p_oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES')
    OR has_any_column_privilege(p_oid, 'SELECT,INSERT,UPDATE,REFERENCES')
  )
$$;

-- The relation a table is, and the relation a column belongs to: the table that holds the
-- column. The names are the ones the row carries, and they are looked up in the catalogs
-- rather than resolved: resolving a qualified name asks PostgreSQL for permission on the
-- schema, and a reader who may not use a schema must still be able to learn that they may
-- not read its metadata.
CREATE FUNCTION platform.metadata_relation(p_schema text, p_table text)
RETURNS oid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = p_schema AND c.relname = p_table
     AND c.relkind IN ('r','p','v','m','f')
$$;

-- The object a metadata row names: the schema itself, the table itself, the
-- table a column belongs to.
CREATE FUNCTION platform.metadata_item(p_scope text, p_schema text, p_table text)
RETURNS oid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE p_scope
    WHEN 'schema' THEN
      (SELECT n.oid FROM pg_namespace n WHERE n.nspname = p_schema)
    WHEN 'table' THEN
      platform.metadata_relation(p_schema, p_table)
    WHEN 'column' THEN
      platform.metadata_relation(p_schema, p_table)
    ELSE NULL
  END
$$;

-- May the caller read this column? A column is reached by whoever holds a right on its column:
-- the rule the tables already follow, asked of the column itself. A column that is gone
-- is reached by nobody.
CREATE FUNCTION platform.can_read_column(p_schema text, p_table text, p_column text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((
    SELECT has_column_privilege(c.oid, a.attnum, 'SELECT,INSERT,UPDATE,REFERENCES')
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid
     WHERE n.nspname = p_schema AND c.relname = p_table AND a.attname = p_column
       AND a.attnum > 0 AND NOT a.attisdropped
       AND c.relkind IN ('r','p','v','m','f')
  ), false)
$$;

-- May the caller read the metadata of this item? A schema is read by whoever may use it;
-- a table by whoever holds any right on it; a column by whoever holds any right on its
-- column.
CREATE FUNCTION platform.can_read_metadata(
  p_scope text, p_schema text, p_table text, p_column text
) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE p_scope
    WHEN 'schema' THEN coalesce(
      has_schema_privilege(platform.metadata_item(p_scope, p_schema, p_table), 'USAGE'), false)
    WHEN 'table' THEN
      platform.has_item_right(platform.metadata_item(p_scope, p_schema, p_table))
    WHEN 'column' THEN
      platform.can_read_column(p_schema, p_table, p_column)
    ELSE false
  END
$$;

-- Does the caller own the item? The schema owner owns the schema; the table owner owns the
-- table and every column in it. A group that owns the table owns it for its members,
-- which is how a model is delegated without handing over the database.
CREATE FUNCTION platform.owns_metadata(
  p_scope text, p_schema text, p_table text, p_column text
) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE p_scope
    WHEN 'schema' THEN coalesce(pg_has_role(current_user,
      (SELECT nspowner FROM pg_namespace WHERE nspname = p_schema), 'USAGE'), false)
    WHEN 'table' THEN coalesce(pg_has_role(current_user,
      (SELECT relowner FROM pg_class
        WHERE oid = platform.metadata_item(p_scope, p_schema, p_table)), 'USAGE'), false)
    WHEN 'column' THEN coalesce(pg_has_role(current_user,
      (SELECT relowner FROM pg_class
        WHERE oid = platform.metadata_item(p_scope, p_schema, p_table)), 'USAGE'), false)
    ELSE false
  END
$$;

CREATE TABLE platform.item_metadata (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  schema_name text NOT NULL,
  table_name text,
  column_name text,
  key text NOT NULL,
  value jsonb NOT NULL DEFAULT 'null'::jsonb,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  created_by text NOT NULL DEFAULT session_user,
  updated_by text NOT NULL DEFAULT session_user,
  version bigint NOT NULL DEFAULT 1,
  CONSTRAINT item_metadata_scope_check CHECK (scope IN ('schema','table','column')),
  CONSTRAINT item_metadata_schema_check CHECK (octet_length(schema_name) BETWEEN 1 AND 63),
  CONSTRAINT item_metadata_key_check CHECK (octet_length(key) BETWEEN 1 AND 128),
  CONSTRAINT item_metadata_value_check CHECK (octet_length(value::text) <= 65536),
  -- A schema names a schema; a table names a table in one; a column names a column of
  -- one. The shape is checked here, so no row can name an item in more than one form.
  CONSTRAINT item_metadata_target_check CHECK (
    (scope = 'schema' AND table_name IS NULL AND column_name IS NULL)
    OR (scope = 'table' AND table_name IS NOT NULL AND column_name IS NULL)
    OR (scope = 'column' AND table_name IS NOT NULL AND column_name IS NOT NULL))
);
-- One row per key per item: the table's one rule of its own. The names are empty where
-- an item has none, so the keys of a schema are unique as well as the keys of a column.
CREATE UNIQUE INDEX item_metadata_key ON platform.item_metadata
  (scope, schema_name, coalesce(table_name, ''), coalesce(column_name, ''), key);
-- The metadata of one schema, and of one table in it, is read together.
CREATE INDEX item_metadata_item ON platform.item_metadata (schema_name, table_name);
COMMENT ON TABLE platform.item_metadata IS
  'What every schema, its tables and their columns are: one row for each key of each item.';
-- The same stamp every table carries: who wrote it, when, and which version.
SELECT platform.keep_versions('platform.item_metadata');
-- Forced: the owner of the table reads and writes by the same rules as everyone else.
ALTER TABLE platform.item_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.item_metadata FORCE ROW LEVEL SECURITY;

-- Reading: the rows of the items the caller may reach.
CREATE POLICY metadata_read ON platform.item_metadata FOR SELECT TO platform_users
  USING (platform.can_read_metadata(scope, schema_name, table_name, column_name));

-- Writing: the rows of the items the caller owns. The check runs on the new row too, so a
-- row cannot be moved into an item the caller does not own.
CREATE POLICY metadata_write ON platform.item_metadata FOR ALL TO platform_users
  USING (platform.owns_metadata(scope, schema_name, table_name, column_name))
  WITH CHECK (platform.owns_metadata(scope, schema_name, table_name, column_name));

-- Open to every member of platform_users; the policies decide which rows each reaches.
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.item_metadata TO platform_users;

-- The helpers answer about the caller, so they are read with the caller's own rights and are
-- given to the same people.
REVOKE ALL ON FUNCTION platform.metadata_relation(text,text), platform.metadata_item(text,text,text),
  platform.has_item_right(oid), platform.can_read_column(text,text,text),
  platform.can_read_metadata(text,text,text,text), platform.owns_metadata(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.metadata_relation(text,text), platform.metadata_item(text,text,text),
  platform.has_item_right(oid), platform.can_read_column(text,text,text),
  platform.can_read_metadata(text,text,text,text), platform.owns_metadata(text,text,text,text) TO platform_users;

-- ---------------------------------------------------------------------------------------
-- Layouts: the named ways a table is read.
--
-- A layout is a named arrangement of one table's rows: its kind (a grid, a gallery, a
-- kanban, a form), the columns in their order and width, its filter, its sorts and its
-- grouping. PostgreSQL has a word "view" and the platform lists them; a layout is not one.
--
-- Its access rules are PostgreSQL's own, asked of PostgreSQL's own privilege functions:
--
--   * a layout is its maker's (created_by, stamped from session_user, never changed);
--   * a reader sees layouts only of a table they hold a right on: their own; the ones
--     shared with PUBLIC or with a role they are a member of, where they may SELECT every
--     column the layout names; and every shared one of a table they own;
--   * a layout is changed and dropped by its maker; a shared one also by the table's owner;
--   * sharing with a role needs membership of it, or the table; sharing with PUBLIC, with
--     one of the platform's own groups, and publishing a table's default, need the table.
--
-- A definition names a column only as the value of a key called "column", at any depth, so
-- the columns it names are read from it by one rule and cannot disagree with it. A node
-- that names a column of another table says which table it is, and the reader's right on it
-- is asked of that table: a condition through a link table is a condition on that table's
-- columns. A column that is gone or renamed is read by nobody: a layout that names one is
-- its maker's and the table owner's alone until it is mended.
--
-- The table is named by its oid (regclass), as platform.versions names it: a renamed table
-- keeps its layouts, pg_dump writes the name, and nobody else has to carry rows they may not
-- see. Roles are named by name, as every stamp is: a role's name is who it is here.
--
-- Row security is forced, for item_metadata's reason, and a personal layout's versions are its
-- maker's alone, as the layout is.

-- The columns a definition names: every value of a key "column", wherever it is.
CREATE FUNCTION platform.layout_columns(p_definition jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT named #>> '{}'), '{}')
    FROM jsonb_path_query(p_definition, '$.**.column') named
$$;

-- The columns a definition names in the table it is of: every value of a key "column",
-- except where the node says which other table that column is of.
CREATE FUNCTION platform.layout_own_columns(p_definition jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT n #>> '{column}'), '{}')
    FROM jsonb_path_query(p_definition, '$.** ? (@.keyvalue().key == "column")') n
   WHERE NOT (n ? 'table')
$$;

-- The columns a definition names in another table: a node that says which table it is.
CREATE FUNCTION platform.layout_foreign_columns(p_definition jsonb)
RETURNS TABLE(table_name text, column_name text)
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT n #>> '{table}', n #>> '{column}'
    FROM jsonb_path_query(p_definition, '$.** ? (@.keyvalue().key == "column")') n
   WHERE n ? 'table'
$$;

-- May the caller SELECT every column a definition names? A name that is no column of the
-- table is read by nobody, so a rename or a drop closes the layout rather than opening it.
-- A column of another table is asked of that table, and a table that is gone closes it too.
-- And a second look, for a definition that was not written by the rule: no other word or key
-- in it is the name of a column the caller may not read.
CREATE FUNCTION platform.reads_layout(p_relation oid, p_definition jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT FROM unnest(platform.layout_own_columns(p_definition)) AS named(name)
      LEFT JOIN pg_attribute a ON a.attrelid = p_relation AND a.attname = named.name
           AND a.attnum > 0 AND NOT a.attisdropped
     WHERE NOT coalesce(has_column_privilege(p_relation, a.attnum, 'SELECT'), false))
  AND NOT EXISTS (
    SELECT FROM platform.layout_foreign_columns(p_definition) f
      LEFT JOIN pg_class c ON c.oid = to_regclass(f.table_name)
      LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = f.column_name
           AND a.attnum > 0 AND NOT a.attisdropped
     WHERE c.oid IS NULL OR a.attnum IS NULL
        OR NOT coalesce(has_column_privilege(c.oid, a.attnum, 'SELECT'), false))
  AND NOT EXISTS (
    SELECT FROM pg_attribute a
     WHERE a.attrelid = p_relation AND a.attnum > 0 AND NOT a.attisdropped
       AND NOT has_column_privilege(p_relation, a.attnum, 'SELECT')
       AND jsonb_path_exists(p_definition, '$.** ? (@ == $name || @.keyvalue().key == $name)',
                             jsonb_build_object('name', a.attname)))
$$;

-- Does the caller own the table, themself or through a group? A table that is gone is nobody's.
CREATE FUNCTION platform.owns_relation(p_relation oid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(pg_has_role(current_user,
    (SELECT relowner FROM pg_class WHERE oid = p_relation), 'USAGE'), false)
$$;

-- Is the caller one of those a layout is shared with? PUBLIC is everyone, a role is its
-- members, and a role that is gone is nobody: PostgreSQL is asked for the role, no catalog is read.
CREATE FUNCTION platform.layout_shared(p_shared_with text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_shared_with IS NOT NULL AND (p_shared_with = 'public' OR coalesce(
    pg_has_role(session_user, to_regrole(quote_ident(p_shared_with))::oid, 'MEMBER'), false))
$$;

-- May the caller share a layout so? With nobody: always. With a role: its members, and the
-- table's owner. With PUBLIC, with one of the platform's own groups, or as the table's
-- default: the table's owner. The platform's own groups are everybody's, so sharing with
-- one of them is sharing with the world.
CREATE FUNCTION platform.may_share_layout(p_relation oid, p_shared_with text, p_default boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_shared_with IS NULL AND NOT p_default
      OR platform.owns_relation(p_relation)
      OR (NOT p_default AND p_shared_with <> 'public'
          AND p_shared_with NOT IN ('platform_core', 'platform_users', 'platform_admins')
          AND platform.layout_shared(p_shared_with))
$$;

CREATE TABLE platform.layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  relation regclass NOT NULL,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'grid',
  -- Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name.
  shared_with text,
  is_default boolean NOT NULL DEFAULT false,
  definition jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  created_by text NOT NULL DEFAULT session_user,
  updated_by text NOT NULL DEFAULT session_user,
  version bigint NOT NULL DEFAULT 1,
  CONSTRAINT layouts_name_check CHECK (octet_length(name) BETWEEN 1 AND 128),
  CONSTRAINT layouts_kind_check CHECK (kind ~ '^[a-z][a-z0-9_]{0,31}$'),
  CONSTRAINT layouts_shared_check CHECK (octet_length(shared_with) BETWEEN 1 AND 63),
  CONSTRAINT layouts_definition_check CHECK (
    jsonb_typeof(definition) = 'object' AND octet_length(definition::text) <= 65536),
  -- A default nobody else sees is no default.
  CONSTRAINT layouts_default_check CHECK (NOT is_default OR shared_with IS NOT NULL),
  -- A maker's names for one table are their own: no name of theirs meets anybody else's.
  CONSTRAINT layouts_name_key UNIQUE (relation, created_by, name)
);
-- One default for each of those a table's layouts are shared with.
CREATE UNIQUE INDEX layouts_default ON platform.layouts (relation, shared_with) WHERE is_default;

COMMENT ON TABLE platform.layouts IS
  'The named ways a table is read: a grid, a gallery, a kanban, a form, a calendar.';
SELECT platform.keep_versions('platform.layouts');
ALTER TABLE platform.layouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.layouts FORCE ROW LEVEL SECURITY;

CREATE POLICY layouts_read ON platform.layouts FOR SELECT TO platform_users
  USING (platform.has_item_right(relation) AND (
    created_by = session_user
    OR (shared_with IS NOT NULL AND platform.owns_relation(relation))
    OR (platform.layout_shared(shared_with) AND platform.reads_layout(relation, definition))));
-- The stamp has already said who made the row when this is asked.
CREATE POLICY layouts_insert ON platform.layouts FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.has_item_right(relation)
    AND platform.may_share_layout(relation, shared_with, is_default));
-- The check runs on the new row too: a layout cannot be moved to a table, or shared with a
-- role, its writer could not have made it for, nor taken out of the table owner's sight.
CREATE POLICY layouts_update ON platform.layouts FOR UPDATE TO platform_users
  USING (created_by = session_user OR (shared_with IS NOT NULL AND platform.owns_relation(relation)))
  WITH CHECK ((created_by = session_user OR (shared_with IS NOT NULL AND platform.owns_relation(relation)))
    AND platform.has_item_right(relation)
    AND platform.may_share_layout(relation, shared_with, is_default));
CREATE POLICY layouts_delete ON platform.layouts FOR DELETE TO platform_users
  USING (created_by = session_user OR (shared_with IS NOT NULL AND platform.owns_relation(relation)));

-- Fifty layouts of one maker for one table: enough for a table read many ways, and few
-- enough that a table is not crowded with them. The count is the maker's own rows, which
-- are the only ones the maker may read.
CREATE FUNCTION platform.layout_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.layouts
       WHERE relation = NEW.relation AND created_by = session_user) >= 50 THEN
    RAISE EXCEPTION 'A table may hold fifty layouts of one maker, and no more.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_layout_limit BEFORE INSERT ON platform.layouts
  FOR EACH ROW EXECUTE FUNCTION platform.layout_limit();

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.layouts TO platform_users;
REVOKE ALL ON FUNCTION platform.layout_columns(jsonb), platform.layout_own_columns(jsonb),
  platform.layout_foreign_columns(jsonb),
  platform.reads_layout(oid, jsonb), platform.owns_relation(oid), platform.layout_shared(text),
  platform.may_share_layout(oid, text, boolean), platform.layout_limit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.layout_columns(jsonb), platform.layout_own_columns(jsonb),
  platform.layout_foreign_columns(jsonb),
  platform.reads_layout(oid, jsonb), platform.owns_relation(oid), platform.layout_shared(text),
  platform.may_share_layout(oid, text, boolean), platform.layout_limit() TO platform_users;

-- ---------------------------------------------------------------------------------------
-- The catalog and the access rules, as the caller may see them.
--
-- These are the questions the interface asks, written once, so that psql gets the answers
-- the interface gets: SELECT * FROM platform.catalog_tables. Each view reads PostgreSQL's
-- catalogs with the caller's own rights (security_invoker) and asks PostgreSQL's own
-- privilege functions, which answer for the caller. Nothing here decides a right.
--
-- A schema listed here is one the caller may use that is not PostgreSQL's own; the platform's
-- schema is the one system schema, whose model nobody may change.

CREATE VIEW platform.session WITH (security_invoker) AS
  SELECT session_user::text AS username, current_user::text AS effective_role,
         current_database()::text AS database,
         (SELECT version FROM platform.installation) AS platform_version,
         current_setting('server_version') AS server_version,
         has_database_privilege(current_database(), 'CREATE') AS can_create_schema,
         platform.is_operator() AS is_operator,
         -- The roles the caller may admit members to: held WITH ADMIN OPTION, PostgreSQL says.
         ARRAY(SELECT r.name FROM platform.visible_roles() r
                WHERE pg_has_role(r.name::name, 'MEMBER WITH ADMIN OPTION') ORDER BY 1) AS admits;

CREATE VIEW platform.catalog_schemas WITH (security_invoker) AS
  SELECT n.oid, n.nspname::text AS name, pg_get_userbyid(n.nspowner)::text AS owner,
         CASE WHEN n.nspname = 'platform' THEN 'system' ELSE 'user' END AS kind,
         has_schema_privilege(n.oid, 'CREATE') AND n.nspname <> 'platform' AS can_create,
         pg_has_role(current_user, n.nspowner, 'USAGE') AND n.nspname <> 'platform' AS can_alter,
         -- Who may grant is PostgreSQL's answer: the owner, or a holder WITH GRANT OPTION.
         has_schema_privilege(n.oid, 'USAGE WITH GRANT OPTION, CREATE WITH GRANT OPTION')
           AND n.nspname <> 'platform' AS can_grant
    FROM pg_namespace n
   WHERE n.nspname NOT LIKE 'pg\_%' ESCAPE '\' AND n.nspname NOT IN ('information_schema','public')
     AND has_schema_privilege(n.oid, 'USAGE');

-- The relations of those schemas: the platform's own views of the catalog are not tables, nor are the guard's notes.
CREATE VIEW platform.catalog_relations WITH (security_invoker) AS
  SELECT c.oid, s.name AS schema, c.relname::text AS name, s.kind = 'system' AS system, c.relkind,
         c.relrowsecurity, c.relforcerowsecurity, c.relowner
    FROM pg_class c JOIN platform.catalog_schemas s ON s.oid = c.relnamespace
   WHERE c.relkind IN ('r','p','v','m')
     AND NOT (s.kind = 'system' AND c.relname ~ '^(catalog|access|guard)_|^session$');

CREATE VIEW platform.catalog_tables WITH (security_invoker) AS
  SELECT c.schema, c.name, c.relkind::text AS kind, c.relrowsecurity AS rls,
         c.relforcerowsecurity AS force_rls, pg_get_userbyid(c.relowner)::text AS owner,
         obj_description(c.oid, 'pg_class') AS comment, c.system,
         has_table_privilege(c.oid, 'SELECT') AS can_select,
         has_table_privilege(c.oid, 'INSERT') AS can_insert,
         has_table_privilege(c.oid, 'UPDATE') AS can_update,
         has_table_privilege(c.oid, 'DELETE') AS can_delete,
         has_table_privilege(c.oid, 'TRUNCATE') AND NOT c.system AND NOT k.keeps AS can_truncate,
         k.keeps AS keeps_versions,
         pg_has_role(current_user, c.relowner, 'USAGE') AND NOT c.system AS can_alter,
         NOT c.system AND (
           has_table_privilege(c.oid, 'SELECT WITH GRANT OPTION, INSERT WITH GRANT OPTION, UPDATE WITH GRANT OPTION, DELETE WITH GRANT OPTION, TRUNCATE WITH GRANT OPTION, REFERENCES WITH GRANT OPTION, TRIGGER WITH GRANT OPTION')
           OR has_any_column_privilege(c.oid, 'SELECT WITH GRANT OPTION, INSERT WITH GRANT OPTION, UPDATE WITH GRANT OPTION, REFERENCES WITH GRANT OPTION')) AS can_grant
    FROM platform.catalog_relations c
    CROSS JOIN LATERAL (SELECT EXISTS (SELECT FROM pg_trigger t WHERE t.tgrelid = c.oid
      AND t.tgfoid = 'platform.keep_version()'::regprocedure) AS keeps) k
   WHERE has_any_column_privilege(c.oid, 'SELECT,INSERT,UPDATE')
      OR has_table_privilege(c.oid, 'DELETE,TRUNCATE')
      OR pg_has_role(current_user, c.relowner, 'USAGE');

CREATE VIEW platform.catalog_columns WITH (security_invoker) AS
  SELECT c.schema, c.name AS "table", a.attname::text AS name, a.attnum::int AS position,
         format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS required,
         pg_get_expr(d.adbin, d.adrelid) AS "default", col_description(c.oid, a.attnum) AS comment,
         a.attgenerated::text AS generated, a.attidentity::text AS identity,
         has_column_privilege(c.oid, a.attnum, 'SELECT') AS can_select,
         has_column_privilege(c.oid, a.attnum, 'INSERT') AS can_insert,
         has_column_privilege(c.oid, a.attnum, 'UPDATE') AS can_update
    FROM platform.catalog_relations c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum;

-- Every constraint, as PostgreSQL defines it. A foreign key says where it points; a key over
-- one column also says which column of the target it points at, which is what a relation is.
CREATE VIEW platform.catalog_constraints WITH (security_invoker) AS
  SELECT c.schema, c.name AS "table", con.conname::text AS name, con.contype::text AS type,
         pg_get_constraintdef(con.oid) AS definition,
         ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(attnum, i)
                 JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
                ORDER BY k.i) AS columns,
         rn.nspname::text AS target_schema, rc.relname::text AS target_table,
         (SELECT a.attname::text FROM pg_attribute a
           WHERE a.attrelid = con.confrelid AND a.attnum = con.confkey[1]) AS target_column,
         CASE WHEN con.contype = 'f' THEN con.confdeltype::text END AS on_delete,
         CASE WHEN con.contype = 'f' THEN con.confupdtype::text END AS on_update,
         con.convalidated AS validated, con.condeferrable AS deferrable
    FROM pg_constraint con
    JOIN platform.catalog_relations c ON c.oid = con.conrelid
    LEFT JOIN pg_class rc ON con.contype = 'f' AND rc.oid = con.confrelid
    LEFT JOIN pg_namespace rn ON rn.oid = rc.relnamespace
   WHERE con.contype IN ('c','u','p','f','x');

CREATE VIEW platform.catalog_indexes WITH (security_invoker) AS
  SELECT c.schema, c.name AS "table", ic.relname::text AS name,
         ARRAY(SELECT a.attname::text FROM unnest(x.indkey::int2[]) WITH ORDINALITY k(attnum, i)
                 JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
                ORDER BY k.i) AS columns,
         x.indisunique AS "unique", x.indisprimary AS "primary"
    FROM pg_index x
    JOIN platform.catalog_relations c ON c.oid = x.indrelid
    JOIN pg_class ic ON ic.oid = x.indexrelid
   WHERE x.indisvalid AND x.indpred IS NULL;

-- Every index of those relations as PostgreSQL would write it again: partial ones, ones over
-- expressions, of any method. catalog_indexes above holds the ones a relation can lean on.
CREATE VIEW platform.catalog_index_definitions WITH (security_invoker) AS
  SELECT c.schema, c.name AS "table", ic.relname::text AS name,
         pg_get_indexdef(x.indexrelid) AS definition, x.indisunique AS "unique",
         x.indisprimary AS "primary", x.indisvalid AS valid,
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = x.indexrelid
                    AND k.conrelid = x.indrelid) AS backs_constraint
    FROM pg_index x
    JOIN platform.catalog_relations c ON c.oid = x.indrelid
    JOIN pg_class ic ON ic.oid = x.indexrelid;

-- The types a column may be given beside PostgreSQL's own: enums, domains, ranges, composites.
CREATE VIEW platform.catalog_types WITH (security_invoker) AS
  SELECT n.nspname::text AS schema, t.typname::text AS bare, n.nspname || '.' || t.typname AS name,
         t.typtype::text AS kind, format_type(t.oid, NULL) AS label
    FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
   WHERE t.typtype IN ('b','c','d','e','r','m') AND t.typrelid = 0
     AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
     AND has_schema_privilege(n.oid, 'USAGE')
     AND NOT EXISTS (SELECT 1 FROM pg_type e WHERE e.oid = t.typelem AND e.typarray = t.oid);

-- Every grant, from the ACLs themselves: on a schema, on its tables, on their columns.
CREATE VIEW platform.access_grants WITH (security_invoker) AS
  SELECT x.schema, x."table", x."column",
         CASE WHEN g.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee)::text END AS grantee,
         g.privilege_type::text AS privilege, pg_get_userbyid(g.grantor)::text AS grantor,
         g.is_grantable AS grantable
    FROM (
      SELECT s.name AS schema, NULL::text AS "table", NULL::text AS "column",
             coalesce(n.nspacl, acldefault('n', n.nspowner)) AS acl
        FROM platform.catalog_schemas s JOIN pg_namespace n ON n.oid = s.oid
      UNION ALL
      SELECT c.schema, c.name, NULL, coalesce(k.relacl, acldefault('r', k.relowner))
        FROM platform.catalog_relations c JOIN pg_class k ON k.oid = c.oid
      UNION ALL
      SELECT c.schema, c.name, a.attname::text, a.attacl
        FROM platform.catalog_relations c
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
       WHERE a.attacl IS NOT NULL
    ) x, LATERAL aclexplode(x.acl) g;

-- Row policies, and whether each applies to the caller: by name, through a group, or as PUBLIC.
CREATE VIEW platform.access_policies WITH (security_invoker) AS
  SELECT schemaname::text AS schema, tablename::text AS "table", policyname::text AS name,
         permissive, roles::text[] AS roles, cmd AS command, qual AS "using", with_check AS "check",
         EXISTS (SELECT 1 FROM unnest(roles) r
                  WHERE r = 'public'
                     OR pg_has_role(session_user, to_regrole(quote_ident(r::text))::oid, 'MEMBER')) AS applies
    FROM pg_policies;

-- The rights a role's new objects start with in a schema, or everywhere: ALTER DEFAULT
-- PRIVILEGES. Each row is one privilege a future table, sequence, function or type is born with.
CREATE VIEW platform.access_default_grants WITH (security_invoker) AS
  SELECT pg_get_userbyid(d.defaclrole)::text AS for_role, n.nspname::text AS schema,
         CASE d.defaclobjtype WHEN 'r' THEN 'TABLES' WHEN 'S' THEN 'SEQUENCES'
           WHEN 'f' THEN 'FUNCTIONS' WHEN 'T' THEN 'TYPES' WHEN 'n' THEN 'SCHEMAS' END AS objects,
         CASE WHEN g.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee)::text END AS grantee,
         g.privilege_type::text AS privilege, g.is_grantable AS grantable
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace,
         LATERAL aclexplode(d.defaclacl) g
   WHERE n.oid IS NULL OR has_schema_privilege(n.oid, 'USAGE');

-- What a schema holds beside its tables: sequences, functions and procedures, types.
-- The platform's own schema is left out, as it is from the tables.
CREATE VIEW platform.catalog_routines WITH (security_invoker) AS
  SELECT s.name AS schema, p.proname::text AS name, p.oid::regprocedure::text AS signature,
         pg_get_function_identity_arguments(p.oid) AS arguments,
         CASE p.prokind WHEN 'p' THEN NULL ELSE pg_get_function_result(p.oid) END AS returns,
         CASE p.prokind WHEN 'f' THEN 'function' WHEN 'p' THEN 'procedure'
           WHEN 'a' THEN 'aggregate' WHEN 'w' THEN 'window' END AS kind,
         l.lanname::text AS language, p.prosecdef AS security_definer,
         CASE p.provolatile WHEN 'i' THEN 'immutable' WHEN 's' THEN 'stable' ELSE 'volatile' END AS volatility,
         pg_get_userbyid(p.proowner)::text AS owner, obj_description(p.oid, 'pg_proc') AS comment,
         CASE WHEN l.lanname IN ('sql','plpgsql') AND p.prokind IN ('f','p') THEN p.prosrc END AS body,
         EXISTS (SELECT 1 FROM pg_depend e WHERE e.objid = p.oid AND e.deptype = 'e') AS from_extension,
         has_function_privilege(p.oid, 'EXECUTE') AS can_execute,
         pg_has_role(current_user, p.proowner, 'USAGE') AS can_alter
    FROM pg_proc p
    JOIN platform.catalog_schemas s ON s.oid = p.pronamespace AND s.kind = 'user'
    JOIN pg_language l ON l.oid = p.prolang;

CREATE VIEW platform.catalog_sequences WITH (security_invoker) AS
  SELECT s.name AS schema, c.relname::text AS name, format_type(q.seqtypid, NULL) AS type,
         q.seqstart AS start, q.seqincrement AS increment, q.seqmin AS minimum, q.seqmax AS maximum,
         q.seqcycle AS cycle, pg_get_userbyid(c.relowner)::text AS owner,
         (SELECT dn.nspname || '.' || dc.relname || '.' || a.attname
            FROM pg_depend e JOIN pg_class dc ON dc.oid = e.refobjid
            JOIN pg_namespace dn ON dn.oid = dc.relnamespace
            JOIN pg_attribute a ON a.attrelid = e.refobjid AND a.attnum = e.refobjsubid
           WHERE e.objid = c.oid AND e.classid = 'pg_class'::regclass AND e.deptype IN ('a','i')
           LIMIT 1) AS owned_by,
         has_sequence_privilege(c.oid, 'USAGE') AS can_use,
         pg_has_role(current_user, c.relowner, 'USAGE') AS can_alter
    FROM pg_class c
    JOIN platform.catalog_schemas s ON s.oid = c.relnamespace AND s.kind = 'user'
    JOIN pg_sequence q ON q.seqrelid = c.oid
   WHERE c.relkind = 'S';

-- The triggers on a table that are not the platform's own: the guard keeps those.
CREATE VIEW platform.catalog_triggers WITH (security_invoker) AS
  SELECT c.schema, c.name AS "table", t.tgname::text AS name, pg_get_triggerdef(t.oid) AS definition,
         t.tgfoid::regprocedure::text AS function, t.tgenabled <> 'D' AS enabled
    FROM pg_trigger t
    JOIN platform.catalog_relations c ON c.oid = t.tgrelid
   WHERE NOT t.tgisinternal
     AND t.tgfoid NOT IN ('platform.keep_version()'::regprocedure, 'platform.stamp()'::regprocedure,
                          'platform.refuse_truncate()'::regprocedure);

-- What a view is, as PostgreSQL would write it again, and whether it reads as its caller.
CREATE VIEW platform.catalog_views WITH (security_invoker) AS
  SELECT c.schema, c.name, c.relkind::text AS kind, pg_get_viewdef(c.oid) AS definition,
         coalesce((SELECT option_value::boolean FROM pg_options_to_table(k.reloptions)
                    WHERE option_name = 'security_invoker'), false) AS security_invoker,
         c.relkind = 'm' AND k.relispopulated AS populated
    FROM platform.catalog_relations c JOIN pg_class k ON k.oid = c.oid
   WHERE c.relkind IN ('v','m') AND NOT c.system;

-- Extensions: the ones installed, and the ones the server could install.
CREATE VIEW platform.catalog_extensions WITH (security_invoker) AS
  SELECT a.name::text, a.default_version::text AS available, a.installed_version::text AS installed,
         a.comment, n.nspname::text AS schema, x.trusted
    FROM pg_available_extensions a
    LEFT JOIN pg_extension e ON e.extname = a.name
    LEFT JOIN pg_namespace n ON n.oid = e.extnamespace
    LEFT JOIN LATERAL (SELECT bool_or(v.trusted) AS trusted FROM pg_available_extension_versions v
                        WHERE v.name = a.name) x ON true;

-- Grants on what a schema holds beside its tables, from their ACLs.
CREATE VIEW platform.access_object_grants WITH (security_invoker) AS
  SELECT x.schema, x.objects, x.name,
         CASE WHEN g.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee)::text END AS grantee,
         g.privilege_type::text AS privilege, g.is_grantable AS grantable
    FROM (
      SELECT s.name AS schema, 'SEQUENCE' AS objects, quote_ident(s.name) || '.' || quote_ident(c.relname) AS name,
             coalesce(c.relacl, acldefault('s', c.relowner)) AS acl
        FROM pg_class c JOIN platform.catalog_schemas s ON s.oid = c.relnamespace AND s.kind = 'user'
       WHERE c.relkind = 'S'
      UNION ALL
      SELECT s.name, CASE p.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END, p.oid::regprocedure::text,
             coalesce(p.proacl, acldefault('f', p.proowner))
        FROM pg_proc p JOIN platform.catalog_schemas s ON s.oid = p.pronamespace AND s.kind = 'user'
       WHERE p.prokind IN ('f','p')
      UNION ALL
      SELECT s.name, CASE t.typtype WHEN 'd' THEN 'DOMAIN' ELSE 'TYPE' END, format_type(t.oid, NULL),
             coalesce(t.typacl, acldefault('T', t.typowner))
        FROM pg_type t JOIN platform.catalog_schemas s ON s.oid = t.typnamespace AND s.kind = 'user'
       WHERE t.typtype IN ('e','d','r','m')
          OR (t.typtype = 'c' AND (SELECT relkind FROM pg_class WHERE oid = t.typrelid) = 'c')
    ) x, LATERAL aclexplode(x.acl) g;

-- The sessions on this database, as PostgreSQL shows them to the caller: what another role's
-- session is running is shown only to that role and to members of pg_read_all_stats.
CREATE VIEW platform.catalog_sessions WITH (security_invoker) AS
  SELECT a.pid, a.usename::text AS role, a.application_name AS application, a.state,
         a.backend_start::text AS since, a.xact_start::text AS transaction_since,
         a.query_start::text AS query_since, a.wait_event_type AS waiting_on, a.query,
         pg_blocking_pids(a.pid) AS blocked_by, a.pid = pg_backend_pid() AS this_one
    FROM pg_stat_activity a
   WHERE a.datname = current_database() AND a.backend_type = 'client backend';

-- How large each relation the caller may reach is, how many rows PostgreSQL counts in it, and
-- when it was last vacuumed and analyzed.
CREATE VIEW platform.catalog_table_stats WITH (security_invoker) AS
  SELECT c.schema, c.name, c.relkind::text AS kind, s.n_live_tup AS live_rows, s.n_dead_tup AS dead_rows,
         pg_total_relation_size(c.oid) AS bytes, pg_size_pretty(pg_total_relation_size(c.oid)) AS size,
         greatest(s.last_vacuum, s.last_autovacuum)::text AS vacuumed,
         greatest(s.last_analyze, s.last_autoanalyze)::text AS analyzed,
         s.seq_scan AS scans, s.idx_scan AS index_scans,
         pg_has_role(current_user, c.relowner, 'USAGE') OR has_table_privilege(c.oid, 'MAINTAIN') AS can_maintain
    FROM platform.catalog_relations c
    JOIN pg_stat_all_tables s ON s.relid = c.oid
   WHERE NOT c.system AND (has_any_column_privilege(c.oid, 'SELECT,INSERT,UPDATE')
      OR pg_has_role(current_user, c.relowner, 'USAGE'));

-- The roles worth asking about in a schema: the ones the caller sees and the ones its
-- ACLs name, where each is still a role. PUBLIC is asked about as a role named public.
CREATE FUNCTION platform.roles_in(p_schema text) RETURNS TABLE(name text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT known.name FROM (
    SELECT r.name FROM platform.visible_roles() r WHERE r.name NOT LIKE 'pg\_%' ESCAPE '\'
    UNION SELECT g.grantee FROM platform.access_grants g
           WHERE g.schema = p_schema AND g.grantee <> 'PUBLIC'
    UNION SELECT 'public') known
   WHERE known.name = 'public' OR to_regrole(quote_ident(known.name)) IS NOT NULL
$$;

-- What each role may do with each table of a schema: PostgreSQL's own answer for that
-- role, so a right held through a group or through PUBLIC counts. A privilege that may be
-- held on columns is all, some or none of them.
CREATE FUNCTION platform.reach(p_schema text, p_role text DEFAULT NULL, p_table text DEFAULT NULL)
RETURNS TABLE(role text, "table" text, usage boolean, "select" text, "insert" text, "update" text,
              "references" text, "delete" boolean, "truncate" boolean, "trigger" boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT w.name, c.name, has_schema_privilege(w.name::name, p_schema, 'USAGE'),
         h.held[1], h.held[2], h.held[3], h.held[4],
         has_table_privilege(w.name::name, c.oid, 'DELETE'),
         has_table_privilege(w.name::name, c.oid, 'TRUNCATE'),
         has_table_privilege(w.name::name, c.oid, 'TRIGGER')
    FROM platform.roles_in(p_schema) w, platform.catalog_relations c,
         LATERAL (SELECT array_agg(CASE
                    WHEN has_table_privilege(w.name::name, c.oid, p) THEN 'all'
                    WHEN has_any_column_privilege(w.name::name, c.oid, p) THEN 'some'
                    ELSE 'none' END ORDER BY i) AS held
                    FROM unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) WITH ORDINALITY x(p, i)) h
   WHERE c.schema = p_schema AND (p_role IS NULL OR w.name = p_role)
     AND (p_table IS NULL OR c.name = p_table)
   ORDER BY 2, 1
$$;

GRANT SELECT ON platform.session, platform.catalog_schemas, platform.catalog_relations,
  platform.catalog_tables, platform.catalog_columns, platform.catalog_constraints,
  platform.catalog_indexes, platform.catalog_index_definitions, platform.catalog_types, platform.access_grants,
  platform.access_policies, platform.access_default_grants, platform.catalog_routines,
  platform.catalog_sequences, platform.catalog_triggers,
  platform.catalog_views, platform.catalog_extensions, platform.access_object_grants,
  platform.catalog_sessions, platform.catalog_table_stats
  TO platform_users;
GRANT EXECUTE ON FUNCTION platform.roles_in(text), platform.reach(text, text, text)
  TO platform_users;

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

-- ---------------------------------------------------------------------------------------
-- Settings: what a person has chosen for themself.
--
-- A setting is a name and a value, of the login that wrote it: the colour scheme, the time
-- zone their dates are written in, the page they start on, the columns of a list as they
-- arranged them. The interface names them; PostgreSQL keeps them, and keeps them apart.
--
--   * a setting is its writer's (role, stamped from session_user), and nobody else's: there
--     is no sharing, and an operator reads no more of them than anybody does;
--   * row security is forced, so the owner of the table is held to the same rule. Only a
--     superuser and a role with BYPASSRLS are not, as they are held to no policy at all;
--   * the role is a name, as a layout's maker is: a role that is renamed leaves its settings
--     behind, and the defaults are what it finds.
--
-- Nothing here grants or refuses anything: a setting changes what a person is shown, never
-- what they may read or write. They keep no versions: a setting is not a row of the site's,
-- and what it was last week is nobody's question.
CREATE TABLE platform.settings (
  role text NOT NULL DEFAULT session_user,
  name text NOT NULL,
  value jsonb NOT NULL,
  PRIMARY KEY (role, name),
  CONSTRAINT settings_role_check CHECK (octet_length(role) BETWEEN 1 AND 63),
  CONSTRAINT settings_name_check CHECK (octet_length(name) BETWEEN 1 AND 128),
  CONSTRAINT settings_value_check CHECK (octet_length(value::text) <= 65536)
);
COMMENT ON TABLE platform.settings IS
  'What each person has chosen for themself: read and written by that person alone.';
ALTER TABLE platform.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.settings FORCE ROW LEVEL SECURITY;

-- One rule for every statement: the row is the caller's, before the write and after it, so
-- a setting can be neither read, nor written for, nor handed to, anybody else.
CREATE POLICY settings_own ON platform.settings FOR ALL TO platform_users
  USING (role = session_user)
  WITH CHECK (role = session_user);

-- Two hundred settings of one person: enough for every list they have arranged, and few
-- enough that the table is not somewhere to keep data. A setting written again is not one
-- more, so the one being written is not counted.
CREATE FUNCTION platform.setting_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.settings
       WHERE role = session_user AND name <> NEW.name) >= 200 THEN
    RAISE EXCEPTION 'A person may keep two hundred settings, and no more.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_setting_limit BEFORE INSERT ON platform.settings
  FOR EACH ROW EXECUTE FUNCTION platform.setting_limit();

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.settings TO platform_users;
REVOKE ALL ON FUNCTION platform.setting_limit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.setting_limit() TO platform_users;

-- ---------------------------------------------------------------------------------------
-- Dashboards: the pages a person builds, and shares.
--
-- A dashboard is a named set of widgets. Each widget is drawn from one relation — a table or
-- a view — narrowed by a filter, grouped by a column and added up; nothing of what it shows
-- is kept here. The definition says which relation and which columns a widget asks of, and
-- each reader's own PostgreSQL answers, with the rows their row security lets them see. A
-- dashboard holds no statement of its maker's, and runs none on a reader's behalf.
--
-- A widget may also be a card of words, drawn from no relation: it is read by all the
-- dashboard is shared with, and a link in such a card names a relation, which is asked of
-- the reader's rights as any other relation is.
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

-- May the caller read every relation a dashboard's widgets name, and every column they
-- name? A name that is no relation, or no column of the relation it is named in, is read by
-- nobody, so a rename or a drop closes the dashboard rather than opening it. A widget that
-- names no column — one that counts rows — needs a right on one column of its relation,
-- which is all PostgreSQL asks of a count.
--
-- A card of words is drawn from nothing: a widget that names no relation is read by all it
-- is shared with, and a widget that names a column without a relation of its own by nobody,
-- as before. Every relation a widget names under a key "relation", at any depth — the one
-- it is drawn from, and the one a link in a card of words leads to — is asked of the
-- caller's rights. And a second look, for a definition that was not written by the rule: no
-- other word or key in it is the name of a column of a relation it names that the caller
-- may not read.
CREATE FUNCTION platform.reads_dashboard(p_definition jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH widgets AS (
    SELECT w.widget,
           platform.metadata_relation(w.widget #>> '{relation,schema}',
                                      w.widget #>> '{relation,table}') AS relation
      FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(p_definition -> 'widgets') = 'array'
                  THEN p_definition -> 'widgets' ELSE '[]'::jsonb END) AS w(widget)
  ),
  relations AS (
    SELECT platform.metadata_relation(r.relation #>> '{schema}',
                                      r.relation #>> '{table}') AS relation
      FROM widgets w
      CROSS JOIN LATERAL jsonb_path_query(w.widget, '$.**.relation') AS r(relation)
  )
  SELECT NOT EXISTS (
    SELECT FROM relations r
     WHERE r.relation IS NULL
        OR NOT has_any_column_privilege(r.relation, 'SELECT'))
    AND NOT EXISTS (
      SELECT FROM widgets w
       WHERE w.relation IS NULL AND jsonb_path_exists(w.widget, '$.**.column')
          OR w.relation IS NOT NULL AND EXISTS (
            SELECT FROM jsonb_path_query(w.widget, '$.**.column') AS named
             WHERE NOT coalesce((
               SELECT has_column_privilege(w.relation, a.attnum, 'SELECT')
                 FROM pg_attribute a
                WHERE a.attrelid = w.relation AND a.attname = named #>> '{}'
                  AND a.attnum > 0 AND NOT a.attisdropped), false)))
    AND NOT EXISTS (
      SELECT FROM relations r
        JOIN pg_attribute a ON a.attrelid = r.relation AND a.attnum > 0 AND NOT a.attisdropped
       WHERE NOT has_column_privilege(r.relation, a.attnum, 'SELECT')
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

-- ---------------------------------------------------------------------------------------
-- Jobs: work handed to a process outside PostgreSQL.
--
-- The scheduler runs SQL in the database, as the role that scheduled it. A job is the other
-- half of that: a unit of work the database keeps until something outside it claims the row
-- and does what the row says. What a handler does is its own — it may read a file, call a
-- service, write rows — so nothing here says what a job comes to; what is kept is what a
-- handler needs to take work safely and to be told apart from another handler's work:
--
--   * a job is claimed, not taken: platform.claim_jobs locks the rows it hands out, so two
--     handlers are never given the same job, and a claim that is not renewed runs out, so a
--     handler that dies does not hold its work for ever;
--   * a step that fails is tried again, later, up to the attempts its handler was made with,
--     and is dead when they are spent; what each attempt did is kept in platform.job_runs;
--   * a step is queued when every step it comes after is done, and is given what it says it
--     is given: the run's payload, or the parts of the earlier steps' results it names;
--   * a run may be named by the one who starts it, so that starting it again under that name
--     is the same run and not a second one.
--
-- The rules are PostgreSQL's own, asked of PostgreSQL's own privilege functions, as every
-- other table of the platform's asks them:
--
--   * a handler is run by the members of the role it names as its runner, by the one who made
--     it, and by an operator; a pipeline is seen by its maker, by those it is shared with, by
--     an operator, and by whoever may run one of the handlers it names — for a handler must
--     read the pipeline it is given work from;
--   * a run is started by those who may see the pipeline; a job is claimed, renewed and
--     finished by whoever may run its handler, and by an operator;
--   * a job is what it was made: only its state, its attempts, its claim, its result and its
--     error may change, and a job that has ended is ended.
--
-- What a handler says of its own work is its own word: a handler runs as its own role, with
-- that role's grants and row policies, and nothing here lets it do what that role may not.
-- A role that may run a handler may say anything of that handler's jobs, as a person may
-- write anything in a table they may write.
--
-- Two tables keep no versions, and that is deliberate: platform.job_queue and platform.job_runs
-- are written over and over, by the second, and a version of every claim and every attempt
-- would be a history of nothing. What is versioned is what a person made — the handlers and
-- the pipelines — so that what a handler was, and what a pipeline was, may be read after.
--
-- Nothing here makes a role able to connect, and nothing here names the group whose members
-- run handlers: deploy/images/postgres/sql/handlers.sql makes platform_handlers, and a handler's runner is
-- any role its maker may name. Where that role does not exist yet, nobody may run the
-- handler, and that is all.

-- ---------------------------------------------------------------------------------------
-- Handlers: the processes that claim work.

-- May the caller name this role as a handler's runner? Its own members may; an operator may
-- name any role but the platform's own groups and PUBLIC, which are everybody's, and would
-- make the handler's work everybody's to claim.
CREATE FUNCTION platform.may_name_runner(p_runner text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR (p_runner <> 'public'
          AND p_runner NOT IN ('platform_core', 'platform_users', 'platform_admins')
          AND platform.layout_shared(p_runner))
$$;

CREATE TABLE platform.handlers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  -- The role whose members may claim what this handler is given: a group, by name.
  runner text NOT NULL DEFAULT session_user,
  -- How long a claim holds before another may take the job, and how many attempts a job has.
  lease interval NOT NULL DEFAULT interval '5 minutes',
  attempts integer NOT NULL DEFAULT 3,
  notes text,
  CONSTRAINT handlers_name_check CHECK (name ~ '^[a-z][a-z0-9_]{0,63}$'),
  CONSTRAINT handlers_runner_check CHECK (octet_length(runner) BETWEEN 1 AND 63),
  CONSTRAINT handlers_lease_check CHECK (lease BETWEEN interval '1 second' AND interval '1 day'),
  CONSTRAINT handlers_attempts_check CHECK (attempts BETWEEN 1 AND 20),
  CONSTRAINT handlers_notes_check CHECK (notes IS NULL OR octet_length(notes) <= 1024),
  -- A handler is addressed by its name — a pipeline names it, a job carries it — so one name
  -- is one handler for the whole database, and not one for each of its makers.
  CONSTRAINT handlers_name_key UNIQUE (name)
);
COMMENT ON TABLE platform.handlers IS
  'The processes outside PostgreSQL that claim work: what each is called, who may run it, how long a claim holds and how many attempts a job has.';
SELECT platform.keep_versions('platform.handlers');
ALTER TABLE platform.handlers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.handlers FORCE ROW LEVEL SECURITY;

-- The rule is written out here, and not asked of platform.may_run_handler, which reads this
-- table: a policy may not read the table it is on.
CREATE POLICY handlers_read ON platform.handlers FOR SELECT TO platform_users
  USING (created_by = session_user OR platform.is_operator() OR platform.layout_shared(runner));
-- The stamp has already said who made the row when this is asked.
CREATE POLICY handlers_insert ON platform.handlers FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.may_name_runner(runner));
-- The check runs on the new row too: a handler cannot be moved to a runner its writer could
-- not have named, nor taken out of an operator's sight.
CREATE POLICY handlers_update ON platform.handlers FOR UPDATE TO platform_users
  USING (created_by = session_user OR platform.is_operator())
  WITH CHECK ((created_by = session_user OR platform.is_operator())
    AND platform.may_name_runner(runner));
CREATE POLICY handlers_delete ON platform.handlers FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

-- Twenty handlers of one maker: enough for the work a person hands out, and few enough that
-- the table is not somewhere to keep data.
CREATE FUNCTION platform.handler_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.handlers WHERE created_by = session_user) >= 20 THEN
    RAISE EXCEPTION 'A person may keep twenty handlers, and no more.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_handler_limit BEFORE INSERT ON platform.handlers
  FOR EACH ROW EXECUTE FUNCTION platform.handler_limit();

-- May the caller run this handler? An operator may run any; anyone else may run the ones they
-- made and the ones whose runner they are a member of. A handler that is not there, or is not
-- theirs to see, is not theirs to run.
CREATE FUNCTION platform.may_run_handler(p_handler text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.handlers h
                  WHERE h.name = p_handler AND platform.layout_shared(h.runner))
$$;

-- May the caller run any handler this definition names? It reads the handlers and nothing
-- else, so a policy may ask it of a definition it holds in its own row.
CREATE FUNCTION platform.may_work_definition(p_definition jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(coalesce(p_definition -> 'steps', '[]'::jsonb)) s
                  WHERE platform.may_run_handler(s ->> 'handler'))
$$;

-- ---------------------------------------------------------------------------------------
-- Pipelines: steps in an order, each naming the handler that does it.
--
-- A definition is an object with a "steps" array, and nothing else is read of it:
--
--   {"steps": [
--     {"name": "extract", "handler": "extractor"},
--     {"name": "geocode", "handler": "geocoder", "after": ["extract"],
--      "input": {"rows": {"step": "extract", "path": ["rows"]}}},
--     {"name": "load", "handler": "loader", "after": ["geocode"]}]}
--
-- A step with no "after" starts the run. A step that names steps in "after" is queued when
-- every one of them is done in that run, and is given what "input" says: an object of the
-- keys it names, each taken from the result of the step it names — the whole result where
-- the value is the step's name, the part at "path" where it is an object. A step with no
-- "input" is given the run's payload.
--
-- A step may only come after steps written before it. That one rule makes a cycle
-- impossible, and makes the array read in the order the work is done.

-- May the caller share a pipeline so? With nobody: always. With a role: its members. With
-- PUBLIC and with one of the platform's own groups: an operator.
CREATE FUNCTION platform.may_share_pipeline(p_shared_with text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_shared_with IS NULL
      OR platform.is_operator()
      OR (p_shared_with <> 'public'
          AND p_shared_with NOT IN ('platform_core', 'platform_users', 'platform_admins')
          AND platform.layout_shared(p_shared_with))
$$;

-- What is wrong with this definition, in words, or nothing where it is sound. A step is
-- named once, in lowercase; it names a handler the caller may see; it comes after steps
-- written before it; and what it is given comes from steps written before it.
CREATE FUNCTION platform.pipeline_is_sound(p_definition jsonb) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_step jsonb;
  v_value jsonb;
  v_name text;
  v_key text;
  v_at integer := 0;
  v_seen text[] := ARRAY[]::text[];
BEGIN
  FOR v_step IN SELECT * FROM jsonb_array_elements(coalesce(p_definition -> 'steps', '[]'::jsonb))
  LOOP
    v_at := v_at + 1;
    IF jsonb_typeof(v_step) <> 'object' THEN
      RETURN format('Step %s is not an object.', v_at);
    END IF;
    v_name := v_step ->> 'name';
    IF v_name IS NULL OR v_name !~ '^[a-z][a-z0-9_]{0,63}$' THEN
      RETURN format('Step %s has no name of its own: a name is a lowercase word.', v_at);
    END IF;
    IF v_name = ANY (v_seen) THEN
      RETURN format('Two steps are named %s: a step is named once.', v_name);
    END IF;
    IF NOT EXISTS (SELECT FROM platform.handlers h WHERE h.name = v_step ->> 'handler') THEN
      RETURN format('Step %s names no handler you may see: %s.',
                    v_name, coalesce(v_step ->> 'handler', 'it names none'));
    END IF;
    IF coalesce(jsonb_typeof(v_step -> 'after'), 'array') <> 'array' THEN
      RETURN format('Step %s says what it comes after as something other than a list.', v_name);
    END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(coalesce(v_step -> 'after', '[]'::jsonb)) a
                WHERE jsonb_typeof(a) <> 'string' OR NOT (a #>> '{}' = ANY (v_seen))) THEN
      RETURN format('Step %s comes after something that is not a step written before it.', v_name);
    END IF;
    IF coalesce(jsonb_typeof(v_step -> 'input'), 'object') <> 'object' THEN
      RETURN format('Step %s says what it is given as something other than an object.', v_name);
    END IF;
    FOR v_key, v_value IN SELECT * FROM jsonb_each(coalesce(v_step -> 'input', '{}'::jsonb))
    LOOP
      IF jsonb_typeof(v_value) = 'string' THEN
        IF NOT (v_value #>> '{}' = ANY (v_seen)) THEN
          RETURN format('Step %s is given %s, which is not a step written before it.', v_name, v_key);
        END IF;
      ELSIF jsonb_typeof(v_value) = 'object'
            AND (v_value ->> 'step') = ANY (v_seen)
            AND coalesce(jsonb_typeof(v_value -> 'path'), 'array') = 'array'
            AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(v_value -> 'path', '[]'::jsonb)) p
                             WHERE jsonb_typeof(p) <> 'string') THEN
        CONTINUE;
      ELSE
        RETURN format('Step %s is given %s, which is neither a step written before it nor a part of one.',
                      v_name, v_key);
      END IF;
    END LOOP;
    v_seen := v_seen || v_name;
  END LOOP;
  IF v_at = 0 THEN
    RETURN 'A pipeline is made of steps, and this one has none.';
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION platform.pipeline_sound() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_fault text;
BEGIN
  v_fault := platform.pipeline_is_sound(NEW.definition);
  IF v_fault IS NOT NULL THEN
    RAISE EXCEPTION 'This pipeline is not sound: %', v_fault USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE platform.pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  -- Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name: who else
  -- may start a run of it.
  shared_with text,
  definition jsonb NOT NULL DEFAULT '{"steps":[]}'::jsonb,
  notes text,
  CONSTRAINT pipelines_name_check CHECK (name ~ '^[a-z][a-z0-9_]{0,63}$'),
  CONSTRAINT pipelines_shared_check CHECK (octet_length(shared_with) BETWEEN 1 AND 63),
  CONSTRAINT pipelines_notes_check CHECK (notes IS NULL OR octet_length(notes) <= 1024),
  CONSTRAINT pipelines_definition_check CHECK (
    jsonb_typeof(definition) = 'object'
    AND coalesce(jsonb_typeof(definition -> 'steps'), 'array') = 'array'
    AND octet_length(definition::text) <= 262144),
  -- A pipeline is addressed by its name — a run names it, a job carries it — so one name is
  -- one pipeline for the whole database.
  CONSTRAINT pipelines_name_key UNIQUE (name)
);
COMMENT ON TABLE platform.pipelines IS
  'The steps a run is made of, in their order, each naming the handler that does it.';
SELECT platform.keep_versions('platform.pipelines');
ALTER TABLE platform.pipelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.pipelines FORCE ROW LEVEL SECURITY;

CREATE POLICY pipelines_read ON platform.pipelines FOR SELECT TO platform_users
  USING (created_by = session_user OR platform.is_operator()
      OR platform.layout_shared(shared_with)
      OR platform.may_work_definition(definition));
CREATE POLICY pipelines_insert ON platform.pipelines FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.may_share_pipeline(shared_with));
CREATE POLICY pipelines_update ON platform.pipelines FOR UPDATE TO platform_users
  USING (created_by = session_user OR platform.is_operator())
  WITH CHECK ((created_by = session_user OR platform.is_operator())
    AND platform.may_share_pipeline(shared_with));
CREATE POLICY pipelines_delete ON platform.pipelines FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

CREATE TRIGGER platform_pipeline_sound BEFORE INSERT OR UPDATE ON platform.pipelines
  FOR EACH ROW EXECUTE FUNCTION platform.pipeline_sound();

-- Fifty pipelines of one maker: enough for the work a person orders, and few enough that the
-- table is not somewhere to keep data.
CREATE FUNCTION platform.pipeline_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.pipelines WHERE created_by = session_user) >= 50 THEN
    RAISE EXCEPTION 'A person may keep fifty pipelines, and no more.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_pipeline_limit BEFORE INSERT ON platform.pipelines
  FOR EACH ROW EXECUTE FUNCTION platform.pipeline_limit();

-- May the caller see this pipeline? Its maker, those it is shared with, an operator, and
-- whoever may run one of the handlers it names — who must read it to do the work it hands out.
CREATE FUNCTION platform.sees_pipeline(p_pipeline text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipelines p
                  WHERE p.name = p_pipeline
                    AND (p.created_by = session_user
                         OR platform.layout_shared(p.shared_with)
                         OR platform.may_work_definition(p.definition)))
$$;

-- May the caller start a run of this pipeline? Its maker, those it is shared with, and an
-- operator. A handler that may run a step of it may see it, and is not thereby its author.
CREATE FUNCTION platform.may_enqueue(p_pipeline text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipelines p
                  WHERE p.name = p_pipeline
                    AND (p.created_by = session_user OR platform.layout_shared(p.shared_with)))
$$;

-- ---------------------------------------------------------------------------------------
-- Runs: one start of a pipeline, and the definition it started with.
--
-- A run keeps the pipeline as it was when the run started, so that a step queued late in a
-- run is queued by the order the run was made in, and not by whatever the pipeline has become
-- while the run is under way. Each step of that copy also carries the attempts its handler had
-- then, so that a step queued by a handler that may not see the next step's handler is still
-- queued as that handler would have it. A run keeps no versions: it is a record of what was
-- started, and what it came to is in its jobs.

CREATE TABLE platform.pipeline_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline text NOT NULL,
  -- What the one who started it named it, so that starting it again under that name is the
  -- same run. Nothing is the run's own name.
  key text,
  definition jsonb NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  created_by text NOT NULL DEFAULT session_user,
  CONSTRAINT pipeline_runs_pipeline_check CHECK (octet_length(pipeline) BETWEEN 1 AND 63),
  CONSTRAINT pipeline_runs_key_check CHECK (key IS NULL OR octet_length(key) BETWEEN 1 AND 256),
  CONSTRAINT pipeline_runs_definition_check CHECK (jsonb_typeof(definition) = 'object'),
  CONSTRAINT pipeline_runs_payload_check CHECK (jsonb_typeof(payload) = 'object'
    AND octet_length(payload::text) <= 1048576)
);
CREATE UNIQUE INDEX pipeline_runs_key ON platform.pipeline_runs (pipeline, key)
  WHERE key IS NOT NULL;
CREATE INDEX pipeline_runs_pipeline ON platform.pipeline_runs (pipeline, created_at DESC);
COMMENT ON TABLE platform.pipeline_runs IS
  'One start of a pipeline: the pipeline as it was then, what it was given, and who started it.';
ALTER TABLE platform.pipeline_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.pipeline_runs FORCE ROW LEVEL SECURITY;

-- The rule is written out here, and not asked of platform.sees_run, which reads this table: a
-- policy may not read the table it is on.
CREATE POLICY pipeline_runs_read ON platform.pipeline_runs FOR SELECT TO platform_users
  USING (platform.sees_pipeline(pipeline) OR platform.may_work_definition(definition));
CREATE POLICY pipeline_runs_insert ON platform.pipeline_runs FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.may_enqueue(pipeline));
-- A run is what it was started as: it is never written over, only read and pruned.
CREATE POLICY pipeline_runs_delete ON platform.pipeline_runs FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

-- May the caller see this run? Whoever may see its pipeline, and whoever may run a handler
-- the run was started with.
CREATE FUNCTION platform.sees_run(p_run uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipeline_runs r
                  WHERE r.id = p_run
                    AND (platform.sees_pipeline(r.pipeline)
                         OR platform.may_work_definition(r.definition)))
$$;

-- ---------------------------------------------------------------------------------------
-- The queue: one row for each step of each run, until a handler has done it.
--
-- A job is claimed for a lease. A handler that holds a job past its lease has lost it: the
-- job may then be claimed by another, and what the first handler does with it afterwards is
-- its own work to undo. A handler that may outlive its lease renews it with
-- platform.heartbeat_job, or asks for a longer one.

CREATE TABLE platform.job_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run uuid NOT NULL,
  pipeline text NOT NULL,
  step text NOT NULL,
  handler text NOT NULL,
  -- What the step is given: the run's payload, or the parts of earlier results it named.
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  state text NOT NULL DEFAULT 'queued'
    CONSTRAINT job_queue_state_check CHECK (state IN ('queued', 'claimed', 'done', 'dead')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  -- When the job may next be claimed: now, or later where it is tried again after a failure.
  run_after timestamptz NOT NULL DEFAULT statement_timestamp(),
  claimed_by text,
  claimed_until timestamptz,
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  created_by text NOT NULL DEFAULT session_user,
  CONSTRAINT job_queue_pipeline_check CHECK (octet_length(pipeline) BETWEEN 1 AND 63),
  CONSTRAINT job_queue_step_check CHECK (octet_length(step) BETWEEN 1 AND 63),
  CONSTRAINT job_queue_handler_check CHECK (octet_length(handler) BETWEEN 1 AND 63),
  CONSTRAINT job_queue_payload_check CHECK (jsonb_typeof(payload) = 'object'
    AND octet_length(payload::text) <= 1048576),
  CONSTRAINT job_queue_result_check CHECK (result IS NULL OR octet_length(result::text) <= 1048576),
  CONSTRAINT job_queue_error_check CHECK (error IS NULL OR octet_length(error) <= 8192),
  CONSTRAINT job_queue_attempts_check CHECK (attempts >= 0 AND max_attempts BETWEEN 1 AND 20),
  -- One job for each step of a run: a step tried again is tried as this row, and a step
  -- cannot be queued twice for one run.
  CONSTRAINT job_queue_step_key UNIQUE (run, step)
);
-- What a handler asks for, in the order it is asked: the jobs that are ready for it.
CREATE INDEX job_queue_ready ON platform.job_queue (handler, run_after)
  WHERE state IN ('queued', 'claimed');
CREATE INDEX job_queue_run ON platform.job_queue (run);
COMMENT ON TABLE platform.job_queue IS
  'One step of one run, waiting for the handler that named it: what it is given, who holds it, and what it came to.';
ALTER TABLE platform.job_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.job_queue FORCE ROW LEVEL SECURITY;

CREATE POLICY job_queue_read ON platform.job_queue FOR SELECT TO platform_users
  USING (platform.may_run_handler(handler) OR platform.sees_run(run));
-- A job is made queued and untouched: whatever is claimed, finished or failed is made so by
-- claiming and finishing it, and not by writing it into being. A job is a step of its run's
-- definition, with the handler that step names — which is how a handler queues the step after
-- the one it finished, even where the next step's handler is not one it may see.
CREATE POLICY job_queue_insert ON platform.job_queue FOR INSERT TO platform_users
  WITH CHECK ((platform.may_enqueue(pipeline) OR platform.sees_run(run))
    AND EXISTS (SELECT FROM platform.pipeline_runs r
                 WHERE r.id = job_queue.run AND r.pipeline = job_queue.pipeline
                   AND EXISTS (SELECT FROM jsonb_array_elements(
                                 coalesce(r.definition -> 'steps', '[]'::jsonb)) s
                                WHERE s ->> 'name' = job_queue.step
                                  AND s ->> 'handler' = job_queue.handler))
    AND state = 'queued' AND attempts = 0
    AND claimed_by IS NULL AND claimed_until IS NULL AND result IS NULL AND error IS NULL);
CREATE POLICY job_queue_update ON platform.job_queue FOR UPDATE TO platform_users
  USING (platform.may_run_handler(handler) OR platform.is_operator())
  WITH CHECK (platform.may_run_handler(handler) OR platform.is_operator());
CREATE POLICY job_queue_delete ON platform.job_queue FOR DELETE TO platform_users
  USING (platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipeline_runs r
                  WHERE r.id = job_queue.run AND r.created_by = session_user));

-- What a job may not become: a job is what it was made — its run, its pipeline, its step, its
-- handler and what it was given are the job's own — and a job that has ended is ended, and a
-- job is finished only from where it was claimed. A job waits as long as it was told to wait,
-- so the backoff a failure set is not a handler's to shorten; an operator may hurry a job. What
-- is left to change is what claiming and finishing change.
CREATE FUNCTION platform.job_holds() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.run IS DISTINCT FROM OLD.run
     OR NEW.pipeline IS DISTINCT FROM OLD.pipeline OR NEW.step IS DISTINCT FROM OLD.step
     OR NEW.handler IS DISTINCT FROM OLD.handler OR NEW.payload IS DISTINCT FROM OLD.payload
     OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'A job is what it was made: only its state, its attempts, its claim, its result and its error may change.'
      USING ERRCODE = '23514';
  END IF;
  IF OLD.state IN ('done', 'dead') THEN
    RAISE EXCEPTION 'A job that has ended is ended: it is %, and may not be made %.',
      OLD.state, NEW.state USING ERRCODE = '23514';
  END IF;
  IF NEW.state IN ('done', 'dead') AND OLD.state <> 'claimed' THEN
    RAISE EXCEPTION 'A job is finished only from where it was claimed, and this one was %.',
      OLD.state USING ERRCODE = '23514';
  END IF;
  IF NEW.attempts < OLD.attempts THEN
    RAISE EXCEPTION 'A job''s attempts are counted up: % may not become %.',
      OLD.attempts, NEW.attempts USING ERRCODE = '23514';
  END IF;
  IF NEW.run_after < OLD.run_after AND NOT platform.is_operator() THEN
    RAISE EXCEPTION 'A job waits as long as it was told to wait: it may not be made due sooner.'
      USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER platform_job_holds BEFORE UPDATE ON platform.job_queue
  FOR EACH ROW EXECUTE FUNCTION platform.job_holds();

-- ---------------------------------------------------------------------------------------
-- Attempts: what one claim of one job did.
--
-- A row is written when a job is claimed, and ended when it is finished or when its claim
-- runs out. There is no foreign key to the job: a referential action runs as the owner of the
-- table it is on, and row security is forced here, so a job pruned by the one who started its
-- run would carry its attempts into a rule that hides them. An attempt is pruned with its job,
-- by whoever may prune the job.

CREATE TABLE platform.job_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job uuid NOT NULL,
  run uuid NOT NULL,
  pipeline text NOT NULL,
  step text NOT NULL,
  handler text NOT NULL,
  attempt integer NOT NULL,
  claimed_by text NOT NULL DEFAULT session_user,
  started_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  ended_at timestamptz,
  status text NOT NULL DEFAULT 'running'
    CONSTRAINT job_runs_status_check CHECK (status IN ('running', 'done', 'failed')),
  message text,
  CONSTRAINT job_runs_attempt_check CHECK (attempt >= 1),
  CONSTRAINT job_runs_message_check CHECK (message IS NULL OR octet_length(message) <= 8192),
  CONSTRAINT job_runs_attempt_key UNIQUE (job, attempt)
);
CREATE INDEX job_runs_run ON platform.job_runs (run, started_at DESC);
CREATE INDEX job_runs_pipeline ON platform.job_runs (pipeline, started_at DESC);
COMMENT ON TABLE platform.job_runs IS
  'What one claim of one job did: who held it, when it began, how it ended and what it said.';
ALTER TABLE platform.job_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.job_runs FORCE ROW LEVEL SECURITY;

CREATE POLICY job_runs_read ON platform.job_runs FOR SELECT TO platform_users
  USING (platform.may_run_handler(handler) OR platform.sees_run(run));
CREATE POLICY job_runs_insert ON platform.job_runs FOR INSERT TO platform_users
  WITH CHECK (claimed_by = session_user AND platform.may_run_handler(handler)
    AND status = 'running' AND ended_at IS NULL AND message IS NULL);
-- Whoever may run the handler may end an attempt of it: a claim that ran out is ended by the
-- one who takes the job next.
CREATE POLICY job_runs_update ON platform.job_runs FOR UPDATE TO platform_users
  USING (platform.may_run_handler(handler) OR platform.is_operator())
  WITH CHECK (platform.may_run_handler(handler) OR platform.is_operator());
CREATE POLICY job_runs_delete ON platform.job_runs FOR DELETE TO platform_users
  USING (platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipeline_runs r
                  WHERE r.id = job_runs.run AND r.created_by = session_user));

-- An attempt is what it was: only how it ended and what it said may change, and an attempt
-- that has ended is ended.
CREATE FUNCTION platform.attempt_holds() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.job IS DISTINCT FROM OLD.job
     OR NEW.run IS DISTINCT FROM OLD.run OR NEW.pipeline IS DISTINCT FROM OLD.pipeline
     OR NEW.step IS DISTINCT FROM OLD.step OR NEW.handler IS DISTINCT FROM OLD.handler
     OR NEW.attempt IS DISTINCT FROM OLD.attempt OR NEW.claimed_by IS DISTINCT FROM OLD.claimed_by
     OR NEW.started_at IS DISTINCT FROM OLD.started_at THEN
    RAISE EXCEPTION 'An attempt is what it was: only how it ended and what it said may change.'
      USING ERRCODE = '23514';
  END IF;
  IF OLD.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'An attempt that has ended is ended: it is %, and may not be made %.',
      OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'running' THEN
    RAISE EXCEPTION 'An attempt is ended as done or as failed, and not left running.'
      USING ERRCODE = '23514';
  END IF;
  NEW.ended_at := statement_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER platform_attempt_holds BEFORE UPDATE ON platform.job_runs
  FOR EACH ROW EXECUTE FUNCTION platform.attempt_holds();

-- ---------------------------------------------------------------------------------------
-- Starting, claiming, renewing and finishing: the four things a handler does.
--
-- Each runs with the caller's own rights, as everything here does: the policies decide which
-- rows a caller reaches, and these only write what the caller may write. A handler that may
-- not see a pipeline is told nothing of it, and a handler that may not run a job cannot
-- claim it.
--
-- Work that is ready is announced on the channel platform_jobs, with the run's id, so that a
-- handler that listens is woken rather than waiting for its next poll. Nothing here calls out
-- of the database: a handler comes to PostgreSQL, and PostgreSQL does not go to it.

-- Start a run of a pipeline: one row for the run, and one job for each step that comes after
-- nothing. With a key, a run already started under that key is answered again rather than
-- started a second time.
CREATE FUNCTION platform.enqueue(
  p_pipeline text, p_payload jsonb DEFAULT '{}'::jsonb, p_key text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_run uuid;
  v_definition jsonb;
BEGIN
  SELECT p.definition INTO v_definition FROM platform.pipelines p WHERE p.name = p_pipeline;
  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'No pipeline named % is yours to start.', p_pipeline USING ERRCODE = 'P0002';
  END IF;
  IF p_key IS NOT NULL THEN
    SELECT r.id INTO v_run FROM platform.pipeline_runs r
     WHERE r.pipeline = p_pipeline AND r.key = p_key;
    IF v_run IS NOT NULL THEN RETURN v_run; END IF;
  END IF;
  -- The run keeps the pipeline as it is now, with the attempts each step's handler has now.
  SELECT jsonb_set(v_definition, '{steps}', coalesce((
           SELECT jsonb_agg(s.step || jsonb_build_object('attempts', coalesce(h.attempts, 3))
                            ORDER BY s.ord)
             FROM jsonb_array_elements(coalesce(v_definition -> 'steps', '[]'::jsonb))
                    WITH ORDINALITY AS s(step, ord)
             LEFT JOIN platform.handlers h ON h.name = s.step ->> 'handler'), '[]'::jsonb))
    INTO v_definition;
  INSERT INTO platform.pipeline_runs (pipeline, key, definition, payload)
  VALUES (p_pipeline, p_key, v_definition, coalesce(p_payload, '{}'::jsonb))
  RETURNING id INTO v_run;
  INSERT INTO platform.job_queue (run, pipeline, step, handler, payload, max_attempts)
  SELECT v_run, p_pipeline, s ->> 'name', s ->> 'handler', coalesce(p_payload, '{}'::jsonb),
         coalesce((s ->> 'attempts')::integer, 3)
    FROM jsonb_array_elements(coalesce(v_definition -> 'steps', '[]'::jsonb)) s
   WHERE coalesce(jsonb_array_length(coalesce(s -> 'after', '[]'::jsonb)), 0) = 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pipeline % has no step that starts a run.', p_pipeline USING ERRCODE = 'P0002';
  END IF;
  PERFORM pg_notify('platform_jobs', v_run::text);
  RETURN v_run;
EXCEPTION WHEN unique_violation THEN
  -- Another session started the same run under the same key between the look and the write.
  SELECT r.id INTO v_run FROM platform.pipeline_runs r
   WHERE r.pipeline = p_pipeline AND r.key = p_key;
  IF v_run IS NULL THEN RAISE; END IF;
  RETURN v_run;
END $$;

-- Claim the jobs of one handler that are ready: those queued and due, and those whose claim
-- has run out. Each is locked as it is handed out, so two handlers are never given the same
-- job; each attempt is counted, and an attempt of its own is opened. A lease not given is the
-- handler's own.
CREATE FUNCTION platform.claim_jobs(
  p_handler text, p_limit integer DEFAULT 1, p_lease interval DEFAULT NULL
) RETURNS SETOF platform.job_queue
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    UPDATE platform.job_queue q
       SET state = 'claimed',
           claimed_by = session_user,
           claimed_until = now() + coalesce(p_lease, (SELECT h.lease FROM platform.handlers h
                                                       WHERE h.name = q.handler)),
           attempts = q.attempts + 1
     WHERE q.id IN (
       SELECT j.id FROM platform.job_queue j
        WHERE j.handler = p_handler
          AND ((j.state = 'queued' AND j.run_after <= now())
               OR (j.state = 'claimed' AND j.claimed_until <= now()))
        ORDER BY j.run_after, j.id
        FOR UPDATE SKIP LOCKED
        LIMIT least(greatest(coalesce(p_limit, 1), 1), 100))
    RETURNING q.*
  ), stale AS (
    -- The attempt of a claim that ran out is ended by whoever takes the job next.
    UPDATE platform.job_runs a
       SET status = 'failed',
           message = 'Its claim ran out before the job was finished.'
     WHERE a.status = 'running' AND a.job IN (SELECT id FROM claimed)
    RETURNING a.id
  ), opened AS (
    INSERT INTO platform.job_runs (job, run, pipeline, step, handler, attempt, claimed_by)
    SELECT id, run, pipeline, step, handler, attempts, claimed_by FROM claimed
    RETURNING id
  )
  SELECT * FROM claimed;
END $$;

-- Renew the claim of a job the caller holds. It answers whether the job is still theirs: a
-- job another handler has taken since is not, and its work is no longer the caller's to end.
CREATE FUNCTION platform.heartbeat_job(p_job uuid, p_lease interval DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE platform.job_queue q
     SET claimed_until = now() + coalesce(p_lease, (SELECT h.lease FROM platform.handlers h
                                                     WHERE h.name = q.handler))
   WHERE q.id = p_job AND q.state = 'claimed' AND q.claimed_by = session_user;
  RETURN found;
END $$;

-- Finish a job the caller holds, as done or as failed, and answer what the job became.
--
-- A job done keeps what the handler returned, and every step that comes after it — and whose
-- other steps before it are done — is queued, given what its definition says it is given. A
-- job failed is queued again for later, ten seconds doubled for each attempt, while attempts
-- remain; when they are spent it is dead. Either way the attempt is ended.
CREATE FUNCTION platform.finish_job(
  p_job uuid, p_outcome text, p_result jsonb DEFAULT NULL, p_error text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_job platform.job_queue;
  v_definition jsonb;
  v_payload jsonb;
  v_step jsonb;
  v_ready boolean;
BEGIN
  IF p_outcome NOT IN ('done', 'failed') THEN
    RAISE EXCEPTION 'A job is finished as done or as failed, and % is neither.', p_outcome
      USING ERRCODE = '23514';
  END IF;
  UPDATE platform.job_queue q
     SET state = CASE WHEN p_outcome = 'done' THEN 'done'
                      WHEN q.attempts < q.max_attempts THEN 'queued'
                      ELSE 'dead' END,
         result = CASE WHEN p_outcome = 'done' THEN coalesce(p_result, '{}'::jsonb) END,
         error = CASE WHEN p_outcome = 'done' THEN NULL
                      ELSE coalesce(p_error, 'The handler failed without saying why.') END,
         run_after = CASE WHEN p_outcome = 'done' THEN q.run_after
                          ELSE now() + least(interval '1 hour', interval '10 seconds'
                               * power(2::double precision, (q.attempts - 1)::double precision)) END,
         claimed_by = NULL,
         claimed_until = NULL
   WHERE q.id = p_job AND q.state = 'claimed' AND q.claimed_by = session_user
   RETURNING q.* INTO v_job;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No job % is claimed by you.', p_job USING ERRCODE = 'P0002';
  END IF;
  UPDATE platform.job_runs
     SET status = CASE WHEN p_outcome = 'done' THEN 'done' ELSE 'failed' END,
         message = CASE WHEN p_outcome = 'done' THEN NULL
                        ELSE coalesce(p_error, 'The handler failed without saying why.') END
   WHERE job = p_job AND attempt = v_job.attempts AND claimed_by = session_user;
  IF p_outcome <> 'done' THEN
    RETURN v_job.state;
  END IF;
  SELECT r.definition INTO v_definition FROM platform.pipeline_runs r WHERE r.id = v_job.run;
  FOR v_step IN SELECT * FROM jsonb_array_elements(coalesce(v_definition -> 'steps', '[]'::jsonb))
  LOOP
    CONTINUE WHEN NOT (coalesce(v_step -> 'after', '[]'::jsonb) ? v_job.step);
    -- Every step this one comes after must be done in this run: a step that waits for two
    -- others is queued by the second of them to finish.
    SELECT NOT EXISTS (
             SELECT FROM jsonb_array_elements_text(coalesce(v_step -> 'after', '[]'::jsonb)) a(name)
              WHERE NOT EXISTS (SELECT FROM platform.job_queue j
                                 WHERE j.run = v_job.run AND j.step = a.name AND j.state = 'done'))
      INTO v_ready;
    CONTINUE WHEN NOT v_ready;
    IF v_step ? 'input' THEN
      SELECT coalesce(jsonb_object_agg(e.key, CASE
               WHEN jsonb_typeof(e.value) = 'string' THEN coalesce(p.result, 'null'::jsonb)
               ELSE coalesce(p.result #> ARRAY(SELECT jsonb_array_elements_text(e.value -> 'path')),
                             'null'::jsonb) END), '{}'::jsonb)
        INTO v_payload
        FROM jsonb_each(v_step -> 'input') e
        JOIN platform.job_queue p
          ON p.run = v_job.run
         AND p.step = CASE WHEN jsonb_typeof(e.value) = 'string' THEN e.value #>> '{}'
                           ELSE e.value ->> 'step' END;
    ELSE
      SELECT r.payload INTO v_payload FROM platform.pipeline_runs r WHERE r.id = v_job.run;
    END IF;
    INSERT INTO platform.job_queue (run, pipeline, step, handler, payload, max_attempts)
    VALUES (v_job.run, v_job.pipeline, v_step ->> 'name', v_step ->> 'handler',
            coalesce(v_payload, '{}'::jsonb), coalesce((v_step ->> 'attempts')::integer, 3))
    ON CONFLICT (run, step) DO NOTHING;
  END LOOP;
  PERFORM pg_notify('platform_jobs', v_job.run::text);
  RETURN v_job.state;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.handlers, platform.pipelines TO platform_users;
GRANT SELECT, INSERT, DELETE ON platform.pipeline_runs TO platform_users;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.job_queue, platform.job_runs TO platform_users;
REVOKE ALL ON FUNCTION platform.may_name_runner(text), platform.may_run_handler(text),
  platform.may_work_definition(jsonb), platform.may_share_pipeline(text),
  platform.pipeline_is_sound(jsonb), platform.sees_pipeline(text), platform.may_enqueue(text),
  platform.sees_run(uuid), platform.handler_limit(), platform.pipeline_sound(),
  platform.pipeline_limit(), platform.job_holds(), platform.attempt_holds(),
  platform.enqueue(text, jsonb, text), platform.claim_jobs(text, integer, interval),
  platform.heartbeat_job(uuid, interval), platform.finish_job(uuid, text, jsonb, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.may_name_runner(text), platform.may_run_handler(text),
  platform.may_work_definition(jsonb), platform.may_share_pipeline(text),
  platform.pipeline_is_sound(jsonb), platform.sees_pipeline(text), platform.may_enqueue(text),
  platform.sees_run(uuid), platform.handler_limit(), platform.pipeline_sound(),
  platform.pipeline_limit(), platform.job_holds(), platform.attempt_holds(),
  platform.enqueue(text, jsonb, text), platform.claim_jobs(text, integer, interval),
  platform.heartbeat_job(uuid, interval), platform.finish_job(uuid, text, jsonb, text)
  TO platform_users;

RESET ROLE;

-- Only these functions read the catalogs for a caller. Each one answers about the caller alone,
-- so anyone who may connect the database may ask; the schema itself stays out of PUBLIC's reach.
GRANT EXECUTE ON FUNCTION platform.is_operator(), platform.visible_roles(), platform.visible_memberships()
  TO PUBLIC, platform_users, platform_admins;
GRANT USAGE ON SCHEMA platform TO platform_admins;
