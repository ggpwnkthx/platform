-- Campaigns: the operation's core, written as PostgreSQL.
--
-- This is the hub of the advertising operation: the tenants that hold the work, the
-- advertisers it is done for, the contracts that are signed, and the objectives that
-- deliver them. The audiences, the places and the measurement live in their own schemas
-- and look here for the tenant and the objective they belong to.
--
-- Modeled on a Keystone 6 project (tenants, advertisers, contracts, objectives with dated
-- revisions, audiences, geoframes, markets, matchbacks), but not a copy of it. Where that
-- project kept a rule in a hook or an access function, this file keeps it in PostgreSQL:
--
--   Keystone                              here
--   ------------------------------------  ---------------------------------------------------
--   Tenant list + CASL abilities          a group role per tenant; row policies ask for it
--   tenantFields (inherited tenants)      campaigns.reader_tenants(): the tenants you are in,
--                                         and the sub-tenants the parent_id names
--   Revision list (each change of terms)  the objective's versions, which every table keeps
--   derive-budget hooks                   campaigns.price_objective(), a trigger
--   Contract must keep a Tenant           a deferred constraint trigger, checked at commit
--   Tenancy granted by the administrator  campaigns.contract_is_claimable(): a planner gives a
--                                         contract to their own tenant, and nothing else
--   Market duplicate-title hook           UNIQUE (advertiser_id, title)
--   currentRevision virtual field         the objective itself: its versions are the rest
--   fieldMode 'read' for non-admins       column privileges: GRANT UPDATE (columns)
--   User, Permission, TokenGrant          LOGIN roles, GRANT, and the sign-in through the issuer
--   SavedQuery                            the platform's own saved layouts
--
-- Run once, as the server's superuser, after packages/core/migrations/0001_platform.sql and
-- sql/roles.sql:
--   PGOPTIONS='-c deployment.admin=admin@example.com' psql -1 -f sql/roles.sql \
--     -f sql/campaigns.sql -f sql/audiences.sql -f sql/places.sql \
--     -f sql/measurement.sql -f sql/demo.sql

CREATE SCHEMA campaigns AUTHORIZATION campaigns_admins;
COMMENT ON SCHEMA campaigns IS 'Tenants, advertisers, contracts and the objectives they deliver.';

-- Everything below is made by the group that owns the schema, so the group owns it.
SET ROLE campaigns_admins;

-- ---------------------------------------------------------------------------------------
-- Tenants. A tenant is a group role; the row names it, and says where it sits.
SELECT platform.create_table('campaigns', 'tenants');
ALTER TABLE campaigns.tenants
  ADD COLUMN title text NOT NULL UNIQUE,
  ADD COLUMN role name NOT NULL UNIQUE
    CONSTRAINT tenants_role_check CHECK (role::text ~ '^[a-z_][a-z0-9_]*$'),
  ADD COLUMN parent_id uuid REFERENCES campaigns.tenants ON DELETE SET NULL,
  ADD COLUMN notes text;
COMMENT ON COLUMN campaigns.tenants.role IS 'The group role whose members belong to the tenant.';
COMMENT ON COLUMN campaigns.tenants.parent_id IS 'The tenant above this one: a parent sees its sub-tenants.';

-- The tenant's role is the group that holds it. It must be a group of its own: a role the
-- deployment shares would give every member of it this tenant's rows, and the role named
-- here is what a policy asks about. So the role must exist, must not be able to sign in,
-- and must not be one of the deployment's own groups.
CREATE FUNCTION campaigns.check_tenant_role() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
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
  IF NEW.role::text IN ('platform_users', 'platform_admins', 'platform_core',
                         'campaigns_admins', 'campaigns_audiences_admins', 'campaigns_places_admins',
                         'campaigns_measurement_admins', 'campaigns_planners', 'campaigns_viewers') THEN
    RAISE EXCEPTION 'The role % is shared by the deployment: every member of it would hold this tenant.', NEW.role
      USING ERRCODE = '23514', HINT = 'Give the tenant a role of its own.';
  END IF;
  -- Two tenants' groups may not be tied to one another: a grant between them would carry
  -- one tenant's members into the other tenant's rows, and the table's parent_id says who
  -- is under whom without that.
  IF EXISTS (
    SELECT 1
      FROM pg_auth_members m
      JOIN campaigns.tenants other ON other.role::text = (SELECT rolname FROM pg_roles WHERE oid = m.member)
     WHERE m.roleid = to_regrole(quote_ident(NEW.role::text)) AND other.id <> NEW.id
  ) OR EXISTS (
    SELECT 1
      FROM pg_auth_members m
      JOIN campaigns.tenants other ON other.role::text = (SELECT rolname FROM pg_roles WHERE oid = m.roleid)
     WHERE m.member = to_regrole(quote_ident(NEW.role::text)) AND other.id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'The group % is tied to another tenant''s group: it would carry one tenant''s members into the other''s rows.', NEW.role
      USING ERRCODE = '23514', HINT = 'Say who is under whom with parent_id, not with a grant.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tenant_role BEFORE INSERT OR UPDATE OF role, parent_id ON campaigns.tenants
  FOR EACH ROW EXECUTE FUNCTION campaigns.check_tenant_role();

-- The tenants a reader may see: the ones whose role they are a member of, and the
-- sub-tenants of those. The tree is the table's own parent_id, so one place says who is
-- under whom. Every rule below asks this one question, so tenancy is said once. The other
-- schemas ask it too, across the boundary.
CREATE FUNCTION campaigns.reader_tenants() RETURNS TABLE (id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH RECURSIVE held AS (
    -- The groups the reader is in, followed through the groups that are not a tenant's own.
    -- A tenant's group belongs to that tenant alone: it is never a road to another tenant,
    -- so a grant between two tenants' groups carries nobody anywhere.
    SELECT r.oid AS role_id
      FROM pg_roles r
     WHERE r.rolname = session_user
    UNION
    SELECT m.roleid
      FROM pg_auth_members m
      JOIN held h ON m.member = h.role_id
     WHERE NOT EXISTS (SELECT 1 FROM campaigns.tenants t
                        WHERE t.role::text = (SELECT rolname FROM pg_roles WHERE oid = h.role_id))
  ), tree AS (
    -- The tenants whose group the reader holds, and the sub-tenants of those.
    SELECT t.id AS tenant_id, t.parent_id
      FROM campaigns.tenants t
     WHERE t.role::text IN (SELECT rolname FROM pg_roles WHERE oid IN (SELECT role_id FROM held))
    UNION
    SELECT child.id, child.parent_id
      FROM campaigns.tenants child JOIN tree ON child.parent_id = tree.tenant_id
  )
  SELECT tree.tenant_id FROM tree
$$;
COMMENT ON FUNCTION campaigns.reader_tenants() IS
  'The tenants a reader may see: the ones they are a member of, and their sub-tenants.';
REVOKE ALL ON FUNCTION campaigns.reader_tenants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.reader_tenants() TO platform_users;

-- A tenant is yours when you are a member of its role, or of the role of a tenant above it.
CREATE POLICY members ON campaigns.tenants FOR SELECT
  USING (id IN (SELECT id FROM campaigns.reader_tenants()));

-- ---------------------------------------------------------------------------------------
-- Advertisers: the brands. Each belongs to one tenant.
SELECT platform.create_table('campaigns', 'advertisers');
ALTER TABLE campaigns.advertisers
  ADD COLUMN title text NOT NULL UNIQUE,
  ADD COLUMN tenant_id uuid NOT NULL REFERENCES campaigns.tenants ON DELETE RESTRICT,
  ADD COLUMN meta text CONSTRAINT advertisers_meta_check CHECK (meta ~ '^act_[0-9]+$'),
  ADD COLUMN freewheel text,
  ADD COLUMN xandr text;
COMMENT ON COLUMN campaigns.advertisers.meta IS 'Meta ad account ID: act_ followed by digits.';
CREATE INDEX ON campaigns.advertisers (tenant_id);
CREATE POLICY tenant ON campaigns.advertisers
  USING (tenant_id IN (SELECT id FROM campaigns.reader_tenants()))
  WITH CHECK (tenant_id IN (SELECT id FROM campaigns.reader_tenants()));

-- ---------------------------------------------------------------------------------------
-- Contracts (insertion orders) and the tenants that see them.
SELECT platform.create_table('campaigns', 'contracts');
ALTER TABLE campaigns.contracts
  ADD COLUMN label text NOT NULL UNIQUE,
  ADD COLUMN signed_on date,
  ADD COLUMN notes text;

SELECT platform.create_table('campaigns', 'contract_tenants');
ALTER TABLE campaigns.contract_tenants
  ADD COLUMN contract_id uuid NOT NULL REFERENCES campaigns.contracts ON DELETE CASCADE,
  ADD COLUMN tenant_id uuid NOT NULL REFERENCES campaigns.tenants ON DELETE CASCADE,
  ADD CONSTRAINT contract_tenants_pair UNIQUE (contract_id, tenant_id);
CREATE INDEX ON campaigns.contract_tenants (tenant_id);
-- Whether a reader is one of the tenants that hold a contract. Asked with the owner's
-- rights, so the rules cannot chase their own tail: the contracts' policy reads the links,
-- and a link that read the contracts would read itself.
CREATE FUNCTION campaigns.reader_holds_contract(p_contract uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM campaigns.contract_tenants ct
                   WHERE ct.contract_id = p_contract
                     AND ct.tenant_id IN (SELECT id FROM campaigns.reader_tenants()))
$$;
COMMENT ON FUNCTION campaigns.reader_holds_contract(uuid) IS
  'Whether one of the reader''s tenants holds this contract.';

-- Whether a reader may say that a tenant holds this contract: no tenant they cannot see
-- holds it already. A contract nobody holds yet may be claimed, so a planner can write one
-- and give it to their own tenant in the same statement.
CREATE FUNCTION campaigns.contract_is_claimable(p_contract uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (SELECT 1 FROM campaigns.contract_tenants ct
                      WHERE ct.contract_id = p_contract
                        AND ct.tenant_id NOT IN (SELECT id FROM campaigns.reader_tenants()))
$$;
COMMENT ON FUNCTION campaigns.contract_is_claimable(uuid) IS
  'Whether the reader may give this contract to one of their tenants.';

-- Whether any tenant at all holds this contract. Asked with the owner's rights, so that a
-- link to a tenant the reader cannot see still counts: the question is about the contract,
-- not about what the reader may see of it. It is asked of a uuid, so a reader who knows the
-- key of a contract they may not see learns that a tenant holds it; the policy below asks it
-- only of the reader's own rows.
CREATE FUNCTION campaigns.contract_is_unheld(p_contract uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (SELECT 1 FROM campaigns.contract_tenants ct
                      WHERE ct.contract_id = p_contract)
$$;
COMMENT ON FUNCTION campaigns.contract_is_unheld(uuid) IS
  'Whether no tenant at all holds this contract: it may still be claimed.';
REVOKE ALL ON FUNCTION campaigns.reader_holds_contract(uuid), campaigns.contract_is_claimable(uuid),
  campaigns.contract_is_unheld(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.reader_holds_contract(uuid), campaigns.contract_is_unheld(uuid)
  TO platform_users;
-- What a claim is worth is asked by the policy of a link, which only a planner writes: it is
-- given to the planners and to this schema's owners alone, so that a reader who may not
-- write one cannot ask it of a contract they cannot see.
GRANT EXECUTE ON FUNCTION campaigns.contract_is_claimable(uuid) TO campaigns_planners, campaigns_admins;

-- A link says a tenant holds a contract. Writing one says a tenant holds a contract, so it
-- is the one thing a planner may not say about somebody else's rows: a planner may give a
-- contract to a tenant they are in, but only while no tenant they cannot see holds it.
-- Any other tenancy is the administrator's to give.
CREATE POLICY tenant ON campaigns.contract_tenants
  USING (tenant_id IN (SELECT id FROM campaigns.reader_tenants()))
  WITH CHECK (tenant_id IN (SELECT id FROM campaigns.reader_tenants())
              AND campaigns.contract_is_claimable(campaigns.contract_tenants.contract_id));

-- A contract is seen by the members of its tenants. One just written has none yet: it is
-- seen by the person who wrote it, but only while no tenant holds it anywhere. The check
-- for links is asked with the owner's rights, so a link to a tenant the writer cannot see
-- still ends the exception: the tenant that holds a row is the only source of access, and
-- the writer's exception is the making of it, not a share of it.
CREATE POLICY tenant ON campaigns.contracts
  USING (campaigns.reader_holds_contract(id)
         OR (created_by = session_user AND campaigns.contract_is_unheld(id)))
  WITH CHECK (true);

-- A contract with no tenant would be seen by nobody, so the transaction that leaves one
-- is refused when it commits.
CREATE FUNCTION campaigns.contract_keeps_a_tenant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE contract uuid;
BEGIN
  IF TG_TABLE_NAME = 'contracts' THEN contract := NEW.id; ELSE contract := OLD.contract_id; END IF;
  IF EXISTS (SELECT 1 FROM campaigns.contracts WHERE id = contract)
     AND NOT EXISTS (SELECT 1 FROM campaigns.contract_tenants WHERE contract_id = contract) THEN
    RAISE EXCEPTION 'A contract needs at least one tenant: link one before saving.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER keeps_a_tenant AFTER INSERT ON campaigns.contracts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION campaigns.contract_keeps_a_tenant();
CREATE CONSTRAINT TRIGGER keeps_a_tenant AFTER DELETE OR UPDATE ON campaigns.contract_tenants
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION campaigns.contract_keeps_a_tenant();

SELECT platform.create_table('campaigns', 'contract_contacts');
ALTER TABLE campaigns.contract_contacts
  ADD COLUMN contract_id uuid NOT NULL REFERENCES campaigns.contracts ON DELETE CASCADE,
  ADD COLUMN person text NOT NULL,
  ADD COLUMN duty text NOT NULL
    CONSTRAINT contract_contacts_duty_check CHECK (duty IN ('project manager', 'ad ops', 'designer'));
CREATE INDEX ON campaigns.contract_contacts (contract_id);
CREATE POLICY contract ON campaigns.contract_contacts
  USING (contract_id IN (SELECT id FROM campaigns.contracts));

-- ---------------------------------------------------------------------------------------
-- Objectives: what a contract delivers. Seen through the contract, or through tenants an
-- administrator gave the objective itself.
SELECT platform.create_table('campaigns', 'objectives');
ALTER TABLE campaigns.objectives
  ADD COLUMN name text NOT NULL,
  ADD COLUMN contract_id uuid NOT NULL REFERENCES campaigns.contracts ON DELETE RESTRICT,
  ADD COLUMN advertiser_id uuid REFERENCES campaigns.advertisers ON DELETE SET NULL,
  ADD COLUMN insight_prefix text,
  ADD COLUMN cpm numeric(12, 2) CONSTRAINT objectives_cpm_check CHECK (cpm >= 0),
  ADD COLUMN currency text NOT NULL DEFAULT 'USD'
    CONSTRAINT objectives_currency_check CHECK (currency IN ('USD', 'CAD', 'EUR', 'GBP')),
  -- The terms. A change of terms is an edit: the version it ends is kept, with who and when.
  ADD COLUMN starts_at timestamptz,
  ADD COLUMN impressions_owed bigint NOT NULL DEFAULT 0
    CONSTRAINT objectives_impressions_check CHECK (impressions_owed >= 0),
  ADD COLUMN budget numeric(14, 2) CONSTRAINT objectives_budget_check CHECK (budget >= 0),
  ADD COLUMN periodicity text,
  ADD COLUMN notes text;
COMMENT ON COLUMN campaigns.objectives.cpm IS 'Cost per thousand impressions. A new CPM re-prices the budget.';
COMMENT ON COLUMN campaigns.objectives.budget IS
  'Impressions owed at the CPM. Change either one and the other follows.';
COMMENT ON COLUMN campaigns.objectives.periodicity IS 'When the budget recurs, as cron: 0 0 1 * * is monthly.';
CREATE INDEX ON campaigns.objectives (contract_id);
CREATE INDEX ON campaigns.objectives (advertiser_id);

SELECT platform.create_table('campaigns', 'objective_tenants');
ALTER TABLE campaigns.objective_tenants
  ADD COLUMN objective_id uuid NOT NULL REFERENCES campaigns.objectives ON DELETE CASCADE,
  ADD COLUMN tenant_id uuid NOT NULL REFERENCES campaigns.tenants ON DELETE CASCADE,
  ADD CONSTRAINT objective_tenants_pair UNIQUE (objective_id, tenant_id);
CREATE POLICY tenant ON campaigns.objective_tenants
  USING (tenant_id IN (SELECT id FROM campaigns.reader_tenants()))
  WITH CHECK (tenant_id IN (SELECT id FROM campaigns.reader_tenants()));

CREATE POLICY inherited ON campaigns.objectives
  USING (contract_id IN (SELECT id FROM campaigns.contracts)
         OR id IN (SELECT objective_id FROM campaigns.objective_tenants))
  WITH CHECK (contract_id IN (SELECT id FROM campaigns.contracts));

-- Whether the reader may see this objective: the policy above, asked of a uuid. The other
-- schemas' rules ask it instead of reading this schema's rows, so that what makes an
-- objective visible is written once, here. A reader who may not see an objective learns
-- nothing of it by asking: the answer is the one their own SELECT gives. The contract's own
-- rule is repeated here rather than asked of the policy, because a function cannot see the
-- row its own statement is inserting, and the policy is what a row made with its links in one
-- statement is checked against.
CREATE FUNCTION campaigns.reader_sees_objective(p_objective uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM campaigns.objectives o
     WHERE o.id = p_objective
       AND (campaigns.reader_holds_contract(o.contract_id)
            OR (EXISTS (SELECT 1 FROM campaigns.contracts c
                         WHERE c.id = o.contract_id AND c.created_by = session_user)
                AND campaigns.contract_is_unheld(o.contract_id))
            OR EXISTS (SELECT 1 FROM campaigns.objective_tenants ot
                        WHERE ot.objective_id = o.id
                          AND ot.tenant_id IN (SELECT id FROM campaigns.reader_tenants()))))
$$;
COMMENT ON FUNCTION campaigns.reader_sees_objective(uuid) IS
  'Whether the reader may see this objective.';
REVOKE ALL ON FUNCTION campaigns.reader_sees_objective(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.reader_sees_objective(uuid) TO platform_users;
-- The other schemas' owners call it from their own rules, with their own rights.
GRANT EXECUTE ON FUNCTION campaigns.reader_sees_objective(uuid)
  TO campaigns_audiences_admins, campaigns_places_admins, campaigns_measurement_admins;

-- A budget and the impressions owed are one commitment, seen from either end:
--   budget = impressions_owed / 1000 * cpm, and impressions_owed = budget * 1000 / cpm.
-- A budget left empty is worked out; whichever of the two changed drives the other.
-- A new CPM re-prices the budget from the impressions owed.
CREATE FUNCTION campaigns.price_objective() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  rate numeric := NEW.cpm;
  repriced boolean := TG_OP = 'UPDATE' AND NEW.cpm IS DISTINCT FROM OLD.cpm;
  impressions_changed boolean := TG_OP = 'INSERT' OR repriced OR NEW.impressions_owed IS DISTINCT FROM OLD.impressions_owed;
  budget_changed boolean := NEW.budget IS NOT NULL AND NOT repriced
    AND (TG_OP = 'INSERT' OR NEW.budget IS DISTINCT FROM OLD.budget);
BEGIN
  IF rate IS NULL OR rate = 0 THEN
    IF budget_changed AND NEW.budget > 0 AND NOT impressions_changed THEN
      RAISE EXCEPTION 'The objective has no CPM, so a budget cannot be turned into impressions.'
        USING ERRCODE = '23514', HINT = 'Give the objective a CPM, or enter the impressions owed.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.budget IS NULL OR repriced THEN
    NEW.budget := round(NEW.impressions_owed / 1000.0 * rate, 2);
  ELSIF budget_changed AND impressions_changed AND TG_OP = 'UPDATE' THEN
    IF NEW.budget <> round(NEW.impressions_owed / 1000.0 * rate, 2) THEN
      RAISE EXCEPTION 'Change the budget or the impressions owed, not both: each is worked out from the other.'
        USING ERRCODE = '23514';
    END IF;
  ELSIF budget_changed AND (TG_OP = 'UPDATE' OR NEW.impressions_owed = 0) THEN
    NEW.impressions_owed := round(NEW.budget * 1000 / rate);
  ELSE
    NEW.budget := round(NEW.impressions_owed / 1000.0 * rate, 2);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER price BEFORE INSERT OR UPDATE ON campaigns.objectives
  FOR EACH ROW EXECUTE FUNCTION campaigns.price_objective();

-- Give a person a tenant, in one call. What a person may do and whose rows they see are two
-- questions, and this answers both: the rights (planner or viewer), and the tenant's
-- group. The membership is still PostgreSQL's own GRANT, made here with the
-- administrators' right to admit.
CREATE FUNCTION campaigns.give_access(p_tenant text, p_member text, p_rights text DEFAULT 'planner')
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE group_role name;
BEGIN
  SELECT role INTO group_role FROM campaigns.tenants WHERE title = p_tenant;
  IF group_role IS NULL THEN
    SELECT role INTO group_role FROM campaigns.tenants WHERE role::text = p_tenant;
  END IF;
  IF group_role IS NULL THEN
    RAISE EXCEPTION 'There is no tenant called %.', p_tenant
      USING ERRCODE = '23514', HINT = 'Name the tenant as the table names it: Northwind, Contoso.';
  END IF;
  IF p_rights = 'planner' THEN
    EXECUTE format('GRANT %I TO %I', 'campaigns_planners', p_member);
  ELSIF p_rights = 'viewer' THEN
    EXECUTE format('GRANT %I TO %I', 'campaigns_viewers', p_member);
  ELSE
    RAISE EXCEPTION 'The rights are planner or viewer, not %.', p_rights USING ERRCODE = '23514';
  END IF;
  EXECUTE format('GRANT %I TO %I', group_role, p_member);
END $$;
COMMENT ON FUNCTION campaigns.give_access(text, text, text) IS
  'Give a person the rights and the tenant: they plan (or read) that tenant''s book.';
REVOKE ALL ON FUNCTION campaigns.give_access(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.give_access(text, text, text) TO campaigns_admins;

RESET ROLE;

-- ---------------------------------------------------------------------------------------
-- Rights. Grants say which tables and columns; the policies above say which rows.
GRANT USAGE ON SCHEMA campaigns TO campaigns_planners, campaigns_viewers;
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns TO campaigns_planners;

-- The other schemas are built on this one: their owners point their tables at these, and
-- must be able to. USAGE lets them name these tables; REFERENCES lets them point at them.
-- Neither is a right on the rows.
GRANT USAGE ON SCHEMA campaigns TO campaigns_audiences_admins, campaigns_places_admins,
  campaigns_measurement_admins;
GRANT REFERENCES ON campaigns.advertisers, campaigns.objectives, campaigns.tenants
  TO campaigns_audiences_admins, campaigns_places_admins, campaigns_measurement_admins;

-- Planners plan: contracts, objectives, and the contracts' tenants and contacts.
GRANT INSERT, UPDATE, DELETE ON
  campaigns.advertisers, campaigns.contracts, campaigns.contract_tenants, campaigns.contract_contacts,
  campaigns.objectives
  TO campaigns_planners;

-- Viewers read everything but the commercial terms.
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns TO campaigns_viewers;
REVOKE SELECT ON campaigns.objectives FROM campaigns_viewers;
GRANT SELECT (id, created_at, updated_at, created_by, updated_by, version,
              name, contract_id, advertiser_id, insight_prefix, currency,
              starts_at, impressions_owed, periodicity, notes)
   ON campaigns.objectives TO campaigns_viewers;

-- ---------------------------------------------------------------------------------------
-- How the interface names and reads the tables. Metadata is the owner's to write.
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
SELECT 'table', 'campaigns', t, NULL, k, to_jsonb(v)
  FROM (VALUES
    ('tenants', 'display_name', 'Tenants'), ('tenants', 'display_column', 'title'),
    ('tenant_members', 'display_name', 'Tenant members'), ('tenant_members', 'display_column', 'member'),
    ('advertisers', 'display_name', 'Advertisers'), ('advertisers', 'display_column', 'title'),
    ('contracts', 'display_name', 'Contracts'), ('contracts', 'display_column', 'label'),
    ('contract_contacts', 'display_name', 'Contract contacts'), ('contract_contacts', 'display_column', 'person'),
    ('objectives', 'display_name', 'Objectives'), ('objectives', 'display_column', 'name')
  ) AS m(t, k, v);

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('schema', 'campaigns', NULL, NULL, 'display_name', '"Campaigns"'),
  ('column', 'campaigns', 'tenants', 'role', 'display_name', '"Group"'),
  ('column', 'campaigns', 'tenants', 'parent_id', 'display_name', '"Parent tenant"'),
  ('column', 'campaigns', 'objectives', 'cpm', 'display_name', '"CPM"');
