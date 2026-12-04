-- Campaigns: what a campaign sold, written as PostgreSQL.
--
-- The address lists a matchback leaves out, and the matchbacks themselves: what an
-- objective sold, measured against households or people. A matchback belongs to no tenant
-- of its own; it is seen through the objectives it measures, which are in the core schema,
-- and through the audiences it leaves out, which are in the audiences schema. The boundary
-- is a real one: this schema has an owner group of its own, and its rows are the
-- measurement team's.
--
-- Run once, as the server's superuser, after sql/roles.sql, sql/campaigns.sql and
-- sql/audiences.sql.

CREATE SCHEMA campaigns_measurement AUTHORIZATION campaigns_measurement_admins;
COMMENT ON SCHEMA campaigns_measurement IS 'The matchbacks: what an objective sold, measured.';

-- Everything below is made by the group that owns the schema, so the group owns it.
SET ROLE campaigns_measurement_admins;

-- ---------------------------------------------------------------------------------------
-- Address lists and matchbacks: measuring what a campaign sold.
SELECT platform.create_table('campaigns_measurement', 'address_lists');
ALTER TABLE campaigns_measurement.address_lists
  ADD COLUMN title text NOT NULL,
  ADD COLUMN tenant_id uuid NOT NULL REFERENCES campaigns.tenants ON DELETE CASCADE,
  ADD COLUMN addresses text[] NOT NULL DEFAULT '{}';
CREATE POLICY tenant ON campaigns_measurement.address_lists
  USING (tenant_id IN (SELECT id FROM campaigns.reader_tenants()));

SELECT platform.create_table('campaigns_measurement', 'matchbacks');
ALTER TABLE campaigns_measurement.matchbacks
  ADD COLUMN name text NOT NULL,
  ADD COLUMN sales_data_filter jsonb,
  ADD COLUMN sales_amount_alternate text,
  ADD COLUMN household_totals boolean NOT NULL DEFAULT false,
  ADD COLUMN breakdowns jsonb NOT NULL DEFAULT '[]' CONSTRAINT matchbacks_breakdowns_check CHECK (
    jsonb_typeof(breakdowns) = 'array'
    AND NOT jsonb_path_exists(breakdowns, 'strict $[*] ? (@.type() != "array" || @.size() > 2)'));
COMMENT ON COLUMN campaigns_measurement.matchbacks.breakdowns IS 'A list of breakdowns, each a list of at most two fields.';

SELECT platform.create_table('campaigns_measurement', 'matchback_objectives');
ALTER TABLE campaigns_measurement.matchback_objectives
  ADD COLUMN matchback_id uuid NOT NULL REFERENCES campaigns_measurement.matchbacks ON DELETE CASCADE,
  ADD COLUMN objective_id uuid NOT NULL REFERENCES campaigns.objectives ON DELETE CASCADE,
  ADD CONSTRAINT matchback_objectives_pair UNIQUE (matchback_id, objective_id);
-- Whether the reader may say what this matchback measures: every objective that measures it
-- already is one they may see, or nothing measures it and it is not another person's. A
-- matchback is seen through the objectives that measure it, so without this a planner could
-- link somebody else's matchback to an objective of their own and be shown the matchback
-- from then on. The links and the matchback are read with the owner's rights, so that the
-- rules cannot chase their own tail: the matchbacks' policy reads the links, and a link that
-- read the matchbacks would read itself. The objectives are asked of the core's own helper,
-- which answers for the reader.
--
-- A matchback nothing measures is its maker's to measure, and a maker writes the matchback
-- and its first link in one statement: the row is not there to be read yet, so "not another
-- person's" is asked of what can be read. A matchback that was committed measures something
-- (the trigger below sees to that), so this is never a way to somebody else's row.
CREATE FUNCTION campaigns_measurement.matchback_is_claimable(p_matchback uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM campaigns_measurement.matchback_objectives mo
                  WHERE mo.matchback_id = p_matchback)
      THEN NOT EXISTS (SELECT 1 FROM campaigns_measurement.matchback_objectives mo
                        WHERE mo.matchback_id = p_matchback
                          AND NOT campaigns.reader_sees_objective(mo.objective_id))
    ELSE NOT EXISTS (SELECT 1 FROM campaigns_measurement.matchbacks m
                      WHERE m.id = p_matchback AND m.created_by <> session_user)
  END
$$;
COMMENT ON FUNCTION campaigns_measurement.matchback_is_claimable(uuid) IS
  'Whether the reader may say what this matchback measures.';

-- A link names two things: the matchback and the objective it measures, and a write needs
-- both: the objective must be one the writer may see, and the matchback must be theirs to
-- measure. A read needs the objective alone, which is the matchback's own rule: a link whose
-- objective the reader may see is a link to a matchback they may see.
CREATE POLICY objective ON campaigns_measurement.matchback_objectives
  USING (objective_id IN (SELECT id FROM campaigns.objectives))
  WITH CHECK (objective_id IN (SELECT id FROM campaigns.objectives)
              AND campaigns_measurement.matchback_is_claimable(matchback_id));

-- A matchback measures what an objective sold, so it must have one. A matchback with no
-- objective would belong to no tenant at all, and would sit for ever in the hands of
-- whoever wrote it. The transaction that leaves one without is refused when it commits.
CREATE FUNCTION campaigns_measurement.matchback_keeps_an_objective() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE matchback uuid;
BEGIN
  IF TG_TABLE_NAME = 'matchbacks' THEN matchback := NEW.id; ELSE matchback := OLD.matchback_id; END IF;
  IF EXISTS (SELECT 1 FROM campaigns_measurement.matchbacks WHERE id = matchback)
     AND NOT EXISTS (SELECT 1 FROM campaigns_measurement.matchback_objectives WHERE matchback_id = matchback) THEN
    RAISE EXCEPTION 'A matchback needs at least one objective: link one before saving.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER keeps_an_objective AFTER INSERT ON campaigns_measurement.matchbacks
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION campaigns_measurement.matchback_keeps_an_objective();
CREATE CONSTRAINT TRIGGER keeps_an_objective AFTER DELETE OR UPDATE ON campaigns_measurement.matchback_objectives
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION campaigns_measurement.matchback_keeps_an_objective();

-- Whether any objective measures this matchback. Asked with the owner's rights, so that a
-- link to an objective the reader cannot see still counts: the question is about the
-- matchback, not about what the reader may see of it. It is asked of a uuid, so a reader who
-- knows the key of a matchback they may not see learns that something measures it; the
-- policy below asks it only of the reader's own rows, and the writer's check asks it of a
-- matchback they are about to measure.
CREATE FUNCTION campaigns_measurement.matchback_is_unmeasured(p_matchback uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (SELECT 1 FROM campaigns_measurement.matchback_objectives mo
                      WHERE mo.matchback_id = p_matchback)
$$;
COMMENT ON FUNCTION campaigns_measurement.matchback_is_unmeasured(uuid) IS
  'Whether no objective measures this matchback yet: it may still be linked to one.';
REVOKE ALL ON FUNCTION campaigns_measurement.matchback_is_unmeasured(uuid),
  campaigns_measurement.matchback_is_claimable(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns_measurement.matchback_is_unmeasured(uuid) TO platform_users;
-- What a claim is worth is asked by the policy of a link, which only a planner writes: it is
-- given to the planners and to this schema's owners alone, so that a reader who may not
-- write one cannot ask it of a matchback they cannot see.
GRANT EXECUTE ON FUNCTION campaigns_measurement.matchback_is_claimable(uuid)
  TO campaigns_planners, campaigns_measurement_admins;

-- A matchback is seen through the objectives it measures. One just written measures
-- nothing: it is seen by the person who wrote it, but only while no objective measures it
-- anywhere. The check for links is asked with the owner's rights, so a link to an
-- objective the writer cannot see still ends the exception.
CREATE POLICY objectives ON campaigns_measurement.matchbacks
  USING (id IN (SELECT matchback_id FROM campaigns_measurement.matchback_objectives)
         OR (created_by = session_user AND campaigns_measurement.matchback_is_unmeasured(id)))
  WITH CHECK (true);

SELECT platform.create_table('campaigns_measurement', 'matchback_omitted_audiences');
ALTER TABLE campaigns_measurement.matchback_omitted_audiences
  ADD COLUMN matchback_id uuid NOT NULL REFERENCES campaigns_measurement.matchbacks ON DELETE CASCADE,
  ADD COLUMN audience_id uuid NOT NULL REFERENCES campaigns_audiences.audiences ON DELETE CASCADE,
  ADD CONSTRAINT matchback_omitted_audiences_pair UNIQUE (matchback_id, audience_id);
-- A link names two things: the matchback that leaves the audience out, and the audience
-- left out. Both must be visible, for a read and for a write: otherwise the link
-- discloses an identifier the reader may not see, the matchback's, when the audience is
-- theirs but the matchback is not.
CREATE POLICY audience ON campaigns_measurement.matchback_omitted_audiences
  USING (matchback_id IN (SELECT id FROM campaigns_measurement.matchbacks)
         AND audience_id IN (SELECT id FROM campaigns_audiences.audiences))
  WITH CHECK (matchback_id IN (SELECT id FROM campaigns_measurement.matchbacks)
              AND audience_id IN (SELECT id FROM campaigns_audiences.audiences));

SELECT platform.create_table('campaigns_measurement', 'matchback_blacklists');
ALTER TABLE campaigns_measurement.matchback_blacklists
  ADD COLUMN matchback_id uuid NOT NULL REFERENCES campaigns_measurement.matchbacks ON DELETE CASCADE,
  ADD COLUMN address_list_id uuid NOT NULL REFERENCES campaigns_measurement.address_lists ON DELETE CASCADE,
  ADD CONSTRAINT matchback_blacklists_pair UNIQUE (matchback_id, address_list_id);
-- A link names two things: the matchback that leaves the address list out, and the list
-- left out. Both must be visible, for a read and for a write: otherwise the link
-- discloses the matchback's identifier to a reader who may not see the matchback.
CREATE POLICY address_list ON campaigns_measurement.matchback_blacklists
  USING (matchback_id IN (SELECT id FROM campaigns_measurement.matchbacks)
         AND address_list_id IN (SELECT id FROM campaigns_measurement.address_lists))
  WITH CHECK (matchback_id IN (SELECT id FROM campaigns_measurement.matchbacks)
              AND address_list_id IN (SELECT id FROM campaigns_measurement.address_lists));

RESET ROLE;

-- ---------------------------------------------------------------------------------------
-- Rights. Grants say which tables and columns; the policies above say which rows.
GRANT USAGE ON SCHEMA campaigns_measurement TO campaigns_planners, campaigns_viewers;
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns_measurement TO campaigns_planners;

-- Planners plan the matchbacks: what they measure and what they leave out.
GRANT INSERT, UPDATE, DELETE ON
  campaigns_measurement.matchbacks, campaigns_measurement.matchback_objectives,
  campaigns_measurement.matchback_omitted_audiences, campaigns_measurement.matchback_blacklists
  TO campaigns_planners;
GRANT UPDATE (title, addresses) ON campaigns_measurement.address_lists TO campaigns_planners;

-- Viewers read everything the matchbacks hold.
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns_measurement TO campaigns_viewers;

-- ---------------------------------------------------------------------------------------
-- How the interface names and reads the tables. Metadata is the owner's to write.
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
SELECT 'table', 'campaigns_measurement', t, NULL, k, to_jsonb(v)
  FROM (VALUES
    ('address_lists', 'display_name', 'Address lists'), ('address_lists', 'display_column', 'title'),
    ('matchbacks', 'display_name', 'Matchbacks'), ('matchbacks', 'display_column', 'name')
  ) AS m(t, k, v);

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('schema', 'campaigns_measurement', NULL, NULL, 'display_name', '"Measurement"');
