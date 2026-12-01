-- Campaigns: an advertising operation, written as PostgreSQL.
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
--   AudienceTag with its order            a join table with a position, filled by a trigger
--   GeoFrame label virtual, regex check   a generated column and a CHECK
--   fieldMode 'read' for non-admins       column privileges: GRANT UPDATE (columns)
--   User, Permission, TokenGrant          LOGIN roles, GRANT, and the sign-in through Dex
--   SavedQuery                            the platform's own saved layouts
--
-- Run once, as the server's superuser, after migrations/0001_platform.sql:
--   PGOPTIONS='-c deployment.admin=admin@example.com' psql -1 -f apply/schema.sql -f apply/demo.sql
--
-- The demonstration rows in demo.sql are the rows of that project: its advertisers, their
-- markets, the places those markets hold and the competitors they watch, with the polygons
-- those places are drawn from. The external IDs it holds come in two forms, an ESQID
-- (EF~17672) and a Placekey (222-222@5r6-t8m-73q), and the check below is written for both.

-- ---------------------------------------------------------------------------------------
-- Roles: the groups that hold the rights, the tenants, and the people.
DO $$
DECLARE
  admin text := coalesce(nullif(current_setting('deployment.admin', true), ''), 'admin@example.com');
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['campaigns_admins', 'campaigns_planners', 'campaigns_viewers',
    'tenant_northwind', 'tenant_northwind_west', 'tenant_contoso']
  LOOP
    -- pg_roles, not to_regrole: a name with an @ in it is not an identifier to parse.
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', name);
    END IF;
  END LOOP;
  FOREACH name IN ARRAY ARRAY[admin, 'alice@example.com', 'bob@example.com', 'carol@example.com']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name) THEN
      EXECUTE format('CREATE ROLE %I LOGIN', name);
    END IF;
    EXECUTE format('GRANT platform_users TO %I', name);
  END LOOP;
  EXECUTE format('GRANT campaigns_admins TO %I WITH ADMIN OPTION', admin);
  -- The administrator of the deployment administers roles: an operator of the platform.
  EXECUTE format('GRANT platform_admins TO %I', admin);
END $$;

GRANT platform_users TO campaigns_admins;
GRANT campaigns_planners TO "alice@example.com", "bob@example.com";
GRANT campaigns_viewers TO "carol@example.com";
GRANT tenant_northwind TO "alice@example.com";
GRANT tenant_contoso TO "bob@example.com";
GRANT tenant_northwind_west TO "carol@example.com";
-- A tenant's parent sees what the tenant sees. That is the tenants table's own parent_id,
-- not a grant: one place says who is under whom, and campaigns.reader_tenants() reads it.

CREATE SCHEMA campaigns AUTHORIZATION campaigns_admins;
COMMENT ON SCHEMA campaigns IS 'Advertisers, contracts, objectives and the audiences they run against.';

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
                         'campaigns_admins', 'campaigns_planners', 'campaigns_viewers') THEN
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
-- under whom. Every rule below asks this one question, so tenancy is said once.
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
REVOKE ALL ON FUNCTION campaigns.reader_holds_contract(uuid), campaigns.contract_is_claimable(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.reader_holds_contract(uuid), campaigns.contract_is_claimable(uuid) TO platform_users;

-- A link says a tenant holds a contract. Writing one says a tenant holds a contract, so it
-- is the one thing a planner may not say about somebody else's rows: a planner may give a
-- contract to a tenant they are in, but only while no tenant they cannot see holds it.
-- Any other tenancy is the administrator's to give.
CREATE POLICY tenant ON campaigns.contract_tenants
  USING (tenant_id IN (SELECT id FROM campaigns.reader_tenants()))
  WITH CHECK (tenant_id IN (SELECT id FROM campaigns.reader_tenants())
              AND campaigns.contract_is_claimable(campaigns.contract_tenants.contract_id));

-- A contract is seen by the members of its tenants. One just written has none yet: it is
-- seen by the person who wrote it until the transaction gives it one.
CREATE POLICY tenant ON campaigns.contracts
  USING (campaigns.reader_holds_contract(id) OR created_by = session_user)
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

-- ---------------------------------------------------------------------------------------
-- Reference data, shared by every tenant.
SELECT platform.create_table('campaigns', 'tags');
ALTER TABLE campaigns.tags ADD COLUMN title text NOT NULL UNIQUE;
CREATE POLICY everyone ON campaigns.tags USING (true);

SELECT platform.create_table('campaigns', 'audience_types');
ALTER TABLE campaigns.audience_types
  ADD COLUMN name text NOT NULL UNIQUE,
  ADD COLUMN abbreviation text NOT NULL,
  ADD COLUMN esqx boolean NOT NULL DEFAULT false;
CREATE POLICY everyone ON campaigns.audience_types USING (true);

SELECT platform.create_table('campaigns', 'data_sources');
ALTER TABLE campaigns.data_sources
  ADD COLUMN title text NOT NULL UNIQUE,
  ADD COLUMN data_type text NOT NULL
    CONSTRAINT data_sources_data_type_check CHECK (data_type IN ('devices', 'households', 'people', 'places')),
  ADD COLUMN filtering jsonb NOT NULL DEFAULT '{}';
CREATE POLICY everyone ON campaigns.data_sources USING (true);

-- ---------------------------------------------------------------------------------------
-- Audiences: who an objective runs against. Seen through their advertiser.
SELECT platform.create_table('campaigns', 'audiences');
ALTER TABLE campaigns.audiences
  ADD COLUMN name text NOT NULL,
  ADD COLUMN advertiser_id uuid NOT NULL REFERENCES campaigns.advertisers ON DELETE CASCADE,
  ADD COLUMN audience_type_id uuid REFERENCES campaigns.audience_types ON DELETE SET NULL,
  ADD COLUMN data_source_id uuid REFERENCES campaigns.data_sources ON DELETE SET NULL,
  ADD COLUMN status boolean NOT NULL DEFAULT true,
  ADD COLUMN rebuild_schedule text NOT NULL DEFAULT '0 0 * * 1',
  ADD COLUMN ttl_length integer NOT NULL DEFAULT 1 CONSTRAINT audiences_ttl_length_check CHECK (ttl_length > 0),
  ADD COLUMN ttl_unit text NOT NULL DEFAULT 'months'
    CONSTRAINT audiences_ttl_unit_check CHECK (ttl_unit IN ('days', 'weeks', 'months')),
  ADD COLUMN data_filter jsonb,
  ADD COLUMN demographic_filter jsonb,
  ADD COLUMN freewheel text,
  ADD COLUMN meta text,
  ADD COLUMN xandr text,
  ADD COLUMN last_device_count integer;
COMMENT ON COLUMN campaigns.audiences.rebuild_schedule IS 'When the audience is rebuilt, as cron: every Monday at midnight by default.';
COMMENT ON COLUMN campaigns.audiences.last_device_count IS 'Written by the build, never by hand.';
CREATE INDEX ON campaigns.audiences (advertiser_id);
CREATE POLICY advertiser ON campaigns.audiences
  USING (advertiser_id IN (SELECT id FROM campaigns.advertisers))
  WITH CHECK (advertiser_id IN (SELECT id FROM campaigns.advertisers));

-- The tags of an audience, in order: the order is the link's own column.
SELECT platform.create_table('campaigns', 'audience_tags');
ALTER TABLE campaigns.audience_tags
  ADD COLUMN audience_id uuid NOT NULL REFERENCES campaigns.audiences ON DELETE CASCADE,
  ADD COLUMN tag_id uuid NOT NULL REFERENCES campaigns.tags ON DELETE CASCADE,
  ADD COLUMN position integer,
  ADD CONSTRAINT audience_tags_pair UNIQUE (audience_id, tag_id),
  ADD CONSTRAINT audience_tags_position UNIQUE (audience_id, position) DEFERRABLE INITIALLY DEFERRED;
CREATE POLICY audience ON campaigns.audience_tags
  USING (audience_id IN (SELECT id FROM campaigns.audiences));
CREATE FUNCTION campaigns.place_tag() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.position IS NULL THEN
    NEW.position := coalesce((SELECT max(position) + 1 FROM campaigns.audience_tags
                               WHERE audience_id = NEW.audience_id), 0);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER place BEFORE INSERT ON campaigns.audience_tags
  FOR EACH ROW EXECUTE FUNCTION campaigns.place_tag();

SELECT platform.create_table('campaigns', 'objective_audiences');
ALTER TABLE campaigns.objective_audiences
  ADD COLUMN objective_id uuid NOT NULL REFERENCES campaigns.objectives ON DELETE CASCADE,
  ADD COLUMN audience_id uuid NOT NULL REFERENCES campaigns.audiences ON DELETE CASCADE,
  ADD CONSTRAINT objective_audiences_pair UNIQUE (objective_id, audience_id);
CREATE POLICY objective ON campaigns.objective_audiences
  USING (objective_id IN (SELECT id FROM campaigns.objectives));

-- ---------------------------------------------------------------------------------------
-- Geoframes: places, drawn as GeoJSON. Shared; a planner may only report an issue.
SELECT platform.create_table('campaigns', 'geoframes');
ALTER TABLE campaigns.geoframes
  ADD COLUMN external_id text NOT NULL UNIQUE
    CONSTRAINT geoframes_external_id_check CHECK (
      external_id ~* '^([A-Z0-9]{1,3}~[0-9]{5,6}|[0-9a-z]{3,4}-[0-9a-z]{3,4}@[0-9a-z]{3,4}-[0-9a-z]{3,4}-[0-9a-z]{3,4})$'),
  ADD COLUMN title text NOT NULL,
  ADD COLUMN source text,
  ADD COLUMN street text,
  ADD COLUMN city text,
  ADD COLUMN state text,
  ADD COLUMN zip_code text,
  ADD COLUMN polygon jsonb NOT NULL CONSTRAINT geoframes_polygon_check CHECK (
    polygon ->> 'type' = 'FeatureCollection'
    AND jsonb_typeof(polygon -> 'features') = 'array'
    AND jsonb_array_length(polygon -> 'features') > 0),
  ADD COLUMN issue_detail text,
  ADD COLUMN label text GENERATED ALWAYS AS (
    title || ' - ' || coalesce(street, '') || ', ' || coalesce(city, '') || ', '
      || coalesce(state, '') || ' ' || coalesce(zip_code, '')) STORED;
COMMENT ON COLUMN campaigns.geoframes.external_id IS
  'An ESQID (EF~17672, 01~00027) or a Placekey (222-222@5r6-t8m-73q): six groups of three or four characters.';
COMMENT ON COLUMN campaigns.geoframes.issue_detail IS 'What is wrong with the polygon, for the data provider.';
CREATE INDEX ON campaigns.geoframes (state, city);
CREATE POLICY everyone ON campaigns.geoframes USING (true);
CREATE FUNCTION campaigns.tidy_address() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW.street := nullif(btrim(NEW.street), '');
  NEW.city := nullif(btrim(NEW.city), '');
  NEW.state := nullif(upper(btrim(NEW.state)), '');
  NEW.zip_code := nullif(btrim(NEW.zip_code), '');
  RETURN NEW;
END $$;
CREATE TRIGGER tidy BEFORE INSERT OR UPDATE ON campaigns.geoframes
  FOR EACH ROW EXECUTE FUNCTION campaigns.tidy_address();

-- Markets: an advertiser's own places and its competitors'.
SELECT platform.create_table('campaigns', 'markets');
ALTER TABLE campaigns.markets
  ADD COLUMN title text NOT NULL,
  ADD COLUMN advertiser_id uuid NOT NULL REFERENCES campaigns.advertisers ON DELETE CASCADE,
  ADD COLUMN status boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT markets_title_per_advertiser UNIQUE (advertiser_id, title);
CREATE POLICY advertiser ON campaigns.markets
  USING (advertiser_id IN (SELECT id FROM campaigns.advertisers))
  WITH CHECK (advertiser_id IN (SELECT id FROM campaigns.advertisers));

SELECT platform.create_table('campaigns', 'market_owned');
ALTER TABLE campaigns.market_owned
  ADD COLUMN market_id uuid NOT NULL REFERENCES campaigns.markets ON DELETE CASCADE,
  ADD COLUMN geoframe_id uuid NOT NULL REFERENCES campaigns.geoframes ON DELETE CASCADE,
  ADD CONSTRAINT market_owned_pair UNIQUE (market_id, geoframe_id);
CREATE POLICY market ON campaigns.market_owned USING (market_id IN (SELECT id FROM campaigns.markets));

SELECT platform.create_table('campaigns', 'market_competitors');
ALTER TABLE campaigns.market_competitors
  ADD COLUMN market_id uuid NOT NULL REFERENCES campaigns.markets ON DELETE CASCADE,
  ADD COLUMN geoframe_id uuid NOT NULL REFERENCES campaigns.geoframes ON DELETE CASCADE,
  ADD CONSTRAINT market_competitors_pair UNIQUE (market_id, geoframe_id);
CREATE POLICY market ON campaigns.market_competitors USING (market_id IN (SELECT id FROM campaigns.markets));

-- ---------------------------------------------------------------------------------------
-- Address lists and matchbacks: measuring what a campaign sold.
SELECT platform.create_table('campaigns', 'address_lists');
ALTER TABLE campaigns.address_lists
  ADD COLUMN title text NOT NULL,
  ADD COLUMN tenant_id uuid NOT NULL REFERENCES campaigns.tenants ON DELETE CASCADE,
  ADD COLUMN addresses text[] NOT NULL DEFAULT '{}';
CREATE POLICY tenant ON campaigns.address_lists
  USING (tenant_id IN (SELECT id FROM campaigns.reader_tenants()));

SELECT platform.create_table('campaigns', 'matchbacks');
ALTER TABLE campaigns.matchbacks
  ADD COLUMN name text NOT NULL,
  ADD COLUMN sales_data_filter jsonb,
  ADD COLUMN sales_amount_alternate text,
  ADD COLUMN household_totals boolean NOT NULL DEFAULT false,
  ADD COLUMN breakdowns jsonb NOT NULL DEFAULT '[]' CONSTRAINT matchbacks_breakdowns_check CHECK (
    jsonb_typeof(breakdowns) = 'array'
    AND NOT jsonb_path_exists(breakdowns, 'strict $[*] ? (@.type() != "array" || @.size() > 2)'));
COMMENT ON COLUMN campaigns.matchbacks.breakdowns IS 'A list of breakdowns, each a list of at most two fields.';

SELECT platform.create_table('campaigns', 'matchback_objectives');
ALTER TABLE campaigns.matchback_objectives
  ADD COLUMN matchback_id uuid NOT NULL REFERENCES campaigns.matchbacks ON DELETE CASCADE,
  ADD COLUMN objective_id uuid NOT NULL REFERENCES campaigns.objectives ON DELETE CASCADE,
  ADD CONSTRAINT matchback_objectives_pair UNIQUE (matchback_id, objective_id);
CREATE POLICY objective ON campaigns.matchback_objectives
  USING (objective_id IN (SELECT id FROM campaigns.objectives));

-- A matchback measures what an objective sold, so it must have one. A matchback with no
-- objective would belong to no tenant at all, and would sit for ever in the hands of
-- whoever wrote it. The transaction that leaves one without is refused when it commits.
CREATE FUNCTION campaigns.matchback_keeps_an_objective() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE matchback uuid;
BEGIN
  IF TG_TABLE_NAME = 'matchbacks' THEN matchback := NEW.id; ELSE matchback := OLD.matchback_id; END IF;
  IF EXISTS (SELECT 1 FROM campaigns.matchbacks WHERE id = matchback)
     AND NOT EXISTS (SELECT 1 FROM campaigns.matchback_objectives WHERE matchback_id = matchback) THEN
    RAISE EXCEPTION 'A matchback needs at least one objective: link one before saving.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER keeps_an_objective AFTER INSERT ON campaigns.matchbacks
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION campaigns.matchback_keeps_an_objective();
CREATE CONSTRAINT TRIGGER keeps_an_objective AFTER DELETE OR UPDATE ON campaigns.matchback_objectives
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION campaigns.matchback_keeps_an_objective();

CREATE POLICY objectives ON campaigns.matchbacks
  USING (id IN (SELECT matchback_id FROM campaigns.matchback_objectives) OR created_by = session_user)
  WITH CHECK (true);

SELECT platform.create_table('campaigns', 'matchback_omitted_audiences');
ALTER TABLE campaigns.matchback_omitted_audiences
  ADD COLUMN matchback_id uuid NOT NULL REFERENCES campaigns.matchbacks ON DELETE CASCADE,
  ADD COLUMN audience_id uuid NOT NULL REFERENCES campaigns.audiences ON DELETE CASCADE,
  ADD CONSTRAINT matchback_omitted_audiences_pair UNIQUE (matchback_id, audience_id);
CREATE POLICY audience ON campaigns.matchback_omitted_audiences
  USING (audience_id IN (SELECT id FROM campaigns.audiences));

SELECT platform.create_table('campaigns', 'matchback_blacklists');
ALTER TABLE campaigns.matchback_blacklists
  ADD COLUMN matchback_id uuid NOT NULL REFERENCES campaigns.matchbacks ON DELETE CASCADE,
  ADD COLUMN address_list_id uuid NOT NULL REFERENCES campaigns.address_lists ON DELETE CASCADE,
  ADD CONSTRAINT matchback_blacklists_pair UNIQUE (matchback_id, address_list_id);
CREATE POLICY address_list ON campaigns.matchback_blacklists
  USING (address_list_id IN (SELECT id FROM campaigns.address_lists));

-- ---------------------------------------------------------------------------------------
-- Views: what used to be virtual fields. security_invoker, so each asks as the reader.
CREATE VIEW campaigns.objective_overview WITH (security_invoker) AS
  SELECT o.id, o.name, c.label AS contract, a.title AS advertiser, o.starts_at,
         o.impressions_owed, o.budget, o.version AS terms_version,
         (SELECT count(*) FROM campaigns.objective_audiences x WHERE x.objective_id = o.id) AS audiences
    FROM campaigns.objectives o
    JOIN campaigns.contracts c ON c.id = o.contract_id
    LEFT JOIN campaigns.advertisers a ON a.id = o.advertiser_id;
COMMENT ON VIEW campaigns.objective_overview IS 'Each objective with its terms and the version they are at.';

CREATE VIEW campaigns.audience_labels WITH (security_invoker) AS
  SELECT a.id, coalesce(string_agg(t.title, ' - ' ORDER BY at.position) || ' - ', '') || a.name AS label
    FROM campaigns.audiences a
    LEFT JOIN campaigns.audience_tags at ON at.audience_id = a.id
    LEFT JOIN campaigns.tags t ON t.id = at.tag_id
   GROUP BY a.id, a.name;

CREATE VIEW campaigns.tenant_paths WITH (security_invoker) AS
  WITH RECURSIVE up AS (
    SELECT id, title, parent_id, title::text AS path FROM campaigns.tenants WHERE parent_id IS NULL
    UNION ALL
    SELECT t.id, t.title, t.parent_id, up.path || ' / ' || t.title
      FROM campaigns.tenants t JOIN up ON t.parent_id = up.id)
  SELECT id, title, path FROM up;

RESET ROLE;

-- ---------------------------------------------------------------------------------------
-- Rights. Grants say which tables and columns; the policies above say which rows.
GRANT USAGE ON SCHEMA campaigns TO campaigns_planners, campaigns_viewers;
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns TO campaigns_planners;

-- Planners plan: contracts, objectives, audiences, markets, matchbacks.
GRANT INSERT, UPDATE, DELETE ON
  campaigns.advertisers, campaigns.contracts, campaigns.contract_tenants, campaigns.contract_contacts,
  campaigns.objectives, campaigns.audience_tags, campaigns.objective_audiences,
  campaigns.markets, campaigns.market_owned, campaigns.market_competitors,
  campaigns.matchbacks, campaigns.matchback_objectives, campaigns.matchback_omitted_audiences,
  campaigns.matchback_blacklists
  TO campaigns_planners;
GRANT INSERT ON campaigns.tags TO campaigns_planners;
-- An audience's build writes its device count and its Xandr ID: a planner never does.
GRANT INSERT (name, advertiser_id, audience_type_id, data_source_id, status, rebuild_schedule,
              ttl_length, ttl_unit, data_filter, demographic_filter, freewheel, meta),
      UPDATE (name, advertiser_id, audience_type_id, data_source_id, status, rebuild_schedule,
              ttl_length, ttl_unit, data_filter, demographic_filter, freewheel, meta),
      DELETE
   ON campaigns.audiences TO campaigns_planners;
-- A planner may report what is wrong with a place, and change nothing else of it.
GRANT UPDATE (issue_detail) ON campaigns.geoframes TO campaigns_planners;
GRANT UPDATE (title, addresses) ON campaigns.address_lists TO campaigns_planners;

-- Viewers read everything but the commercial terms.
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns TO campaigns_viewers;
REVOKE SELECT ON campaigns.objectives FROM campaigns_viewers;
GRANT SELECT (id, created_at, updated_at, created_by, updated_by, version,
              name, contract_id, advertiser_id, insight_prefix, currency,
              starts_at, impressions_owed, periodicity, notes)
   ON campaigns.objectives TO campaigns_viewers;
REVOKE SELECT ON campaigns.objective_overview FROM campaigns_viewers;

-- ---------------------------------------------------------------------------------------
-- How the interface names and reads the tables. Metadata is the owner's to write.
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
SELECT 'table', 'campaigns', t, NULL, k, to_jsonb(v)
  FROM (VALUES
    ('tenants', 'display_name', 'Tenants'), ('tenants', 'display_column', 'title'),
    ('advertisers', 'display_name', 'Advertisers'), ('advertisers', 'display_column', 'title'),
    ('contracts', 'display_name', 'Contracts'), ('contracts', 'display_column', 'label'),
    ('contract_contacts', 'display_name', 'Contract contacts'), ('contract_contacts', 'display_column', 'person'),
    ('objectives', 'display_name', 'Objectives'), ('objectives', 'display_column', 'name'),
    ('tags', 'display_name', 'Tags'), ('tags', 'display_column', 'title'),
    ('audience_types', 'display_name', 'Audience types'), ('audience_types', 'display_column', 'name'),
    ('data_sources', 'display_name', 'Data sources'), ('data_sources', 'display_column', 'title'),
    ('audiences', 'display_name', 'Audiences'), ('audiences', 'display_column', 'name'),
    ('geoframes', 'display_name', 'Geoframes'), ('geoframes', 'display_column', 'label'),
    ('markets', 'display_name', 'Markets'), ('markets', 'display_column', 'title'),
    ('address_lists', 'display_name', 'Address lists'), ('address_lists', 'display_column', 'title'),
    ('matchbacks', 'display_name', 'Matchbacks'), ('matchbacks', 'display_column', 'name')
  ) AS m(t, k, v);

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('schema', 'campaigns', NULL, NULL, 'display_name', '"Campaigns"'),
  ('column', 'campaigns', 'objectives', 'cpm', 'display_name', '"CPM"'),
  ('column', 'campaigns', 'audiences', 'ttl_length', 'display_name', '"Time to live"'),
  ('column', 'campaigns', 'audiences', 'ttl_unit', 'display_name', '"Unit"'),
  ('column', 'campaigns', 'geoframes', 'external_id', 'display_name', '"External ID"'),
  ('column', 'campaigns', 'audiences', 'last_device_count', 'views', '{"list": "show", "row": "readonly", "filter": "show"}'),
  ('column', 'campaigns', 'geoframes', 'polygon', 'views', '{"list": "hide", "row": "show", "filter": "hide"}'),
  ('column', 'campaigns', 'geoframes', 'label', 'views', '{"list": "hide", "row": "readonly", "filter": "show"}');
