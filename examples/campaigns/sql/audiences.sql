-- Campaigns: the audiences, written as PostgreSQL.
--
-- Who an objective runs against, what kind of audience that is, what it is built from, and
-- the tags that name it. An audience belongs to an advertiser, so it is seen through the
-- core's advertisers; an objective reaches an audience through the link table below, so
-- that is seen through the core's objectives. The boundary is a real one: this schema has
-- an owner group of its own, and its rows are the audiences team's.
--
-- Run once, as the server's superuser, after sql/roles.sql and sql/campaigns.sql.

CREATE SCHEMA campaigns_audiences AUTHORIZATION campaigns_audiences_admins;
COMMENT ON SCHEMA campaigns_audiences IS 'The audiences an objective runs against, and what they are built from.';

-- Everything below is made by the group that owns the schema, so the group owns it.
SET ROLE campaigns_audiences_admins;

-- ---------------------------------------------------------------------------------------
-- Reference data, shared by every tenant.
SELECT platform.create_table('campaigns_audiences', 'tags');
ALTER TABLE campaigns_audiences.tags ADD COLUMN title text NOT NULL UNIQUE;
CREATE POLICY everyone ON campaigns_audiences.tags USING (true);

SELECT platform.create_table('campaigns_audiences', 'audience_types');
ALTER TABLE campaigns_audiences.audience_types
  ADD COLUMN name text NOT NULL UNIQUE,
  ADD COLUMN abbreviation text NOT NULL,
  ADD COLUMN esqx boolean NOT NULL DEFAULT false;
CREATE POLICY everyone ON campaigns_audiences.audience_types USING (true);

SELECT platform.create_table('campaigns_audiences', 'data_sources');
ALTER TABLE campaigns_audiences.data_sources
  ADD COLUMN title text NOT NULL UNIQUE,
  ADD COLUMN data_type text NOT NULL
    CONSTRAINT data_sources_data_type_check CHECK (data_type IN ('devices', 'households', 'people', 'places')),
  ADD COLUMN filtering jsonb NOT NULL DEFAULT '{}';
CREATE POLICY everyone ON campaigns_audiences.data_sources USING (true);

-- ---------------------------------------------------------------------------------------
-- Audiences: who an objective runs against. Seen through their advertiser, which is in the
-- core schema: the advertiser's own policy says whose rows it is.
SELECT platform.create_table('campaigns_audiences', 'audiences');
ALTER TABLE campaigns_audiences.audiences
  ADD COLUMN name text NOT NULL,
  ADD COLUMN advertiser_id uuid NOT NULL REFERENCES campaigns.advertisers ON DELETE CASCADE,
  ADD COLUMN audience_type_id uuid REFERENCES campaigns_audiences.audience_types ON DELETE SET NULL,
  ADD COLUMN data_source_id uuid REFERENCES campaigns_audiences.data_sources ON DELETE SET NULL,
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
COMMENT ON COLUMN campaigns_audiences.audiences.rebuild_schedule IS 'When the audience is rebuilt, as cron: every Monday at midnight by default.';
COMMENT ON COLUMN campaigns_audiences.audiences.last_device_count IS 'Written by the build, never by hand.';
CREATE INDEX ON campaigns_audiences.audiences (advertiser_id);
CREATE POLICY advertiser ON campaigns_audiences.audiences
  USING (advertiser_id IN (SELECT id FROM campaigns.advertisers))
  WITH CHECK (advertiser_id IN (SELECT id FROM campaigns.advertisers));

-- The tags of an audience, in order: the order is the link's own column.
SELECT platform.create_table('campaigns_audiences', 'audience_tags');
ALTER TABLE campaigns_audiences.audience_tags
  ADD COLUMN audience_id uuid NOT NULL REFERENCES campaigns_audiences.audiences ON DELETE CASCADE,
  ADD COLUMN tag_id uuid NOT NULL REFERENCES campaigns_audiences.tags ON DELETE CASCADE,
  ADD COLUMN position integer,
  ADD CONSTRAINT audience_tags_pair UNIQUE (audience_id, tag_id),
  ADD CONSTRAINT audience_tags_position UNIQUE (audience_id, position) DEFERRABLE INITIALLY DEFERRED;
CREATE POLICY audience ON campaigns_audiences.audience_tags
  USING (audience_id IN (SELECT id FROM campaigns_audiences.audiences));
CREATE FUNCTION campaigns_audiences.place_tag() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.position IS NULL THEN
    NEW.position := coalesce((SELECT max(position) + 1 FROM campaigns_audiences.audience_tags
                               WHERE audience_id = NEW.audience_id), 0);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER place BEFORE INSERT ON campaigns_audiences.audience_tags
  FOR EACH ROW EXECUTE FUNCTION campaigns_audiences.place_tag();

-- Which audiences an objective runs against. The objective is in the core schema, and its
-- own policy says whose rows it is. The audience is in this schema, and its own policy
-- says whose rows it is. A link names both, so a read and a write need both: otherwise the
-- link discloses the audience's identifier to a reader who may not see the audience.
SELECT platform.create_table('campaigns_audiences', 'objective_audiences');
ALTER TABLE campaigns_audiences.objective_audiences
  ADD COLUMN objective_id uuid NOT NULL REFERENCES campaigns.objectives ON DELETE CASCADE,
  ADD COLUMN audience_id uuid NOT NULL REFERENCES campaigns_audiences.audiences ON DELETE CASCADE,
  ADD CONSTRAINT objective_audiences_pair UNIQUE (objective_id, audience_id);
CREATE POLICY objective ON campaigns_audiences.objective_audiences
  USING (objective_id IN (SELECT id FROM campaigns.objectives)
         AND audience_id IN (SELECT id FROM campaigns_audiences.audiences))
  WITH CHECK (objective_id IN (SELECT id FROM campaigns.objectives)
              AND audience_id IN (SELECT id FROM campaigns_audiences.audiences));

RESET ROLE;

-- ---------------------------------------------------------------------------------------
-- Rights. Grants say which tables and columns; the policies above say which rows.
GRANT USAGE ON SCHEMA campaigns_audiences TO campaigns_planners, campaigns_viewers;
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns_audiences TO campaigns_planners;

-- The measurement schema is built on this one: its owner points the audiences it leaves
-- out at these. USAGE lets it name them; REFERENCES lets it point at them.
GRANT USAGE ON SCHEMA campaigns_audiences TO campaigns_measurement_admins;
GRANT REFERENCES ON campaigns_audiences.audiences TO campaigns_measurement_admins;

-- Planners plan the audiences: they write the links that name them and run them against.
GRANT INSERT, UPDATE, DELETE ON
  campaigns_audiences.audience_tags, campaigns_audiences.objective_audiences
  TO campaigns_planners;
GRANT INSERT ON campaigns_audiences.tags TO campaigns_planners;
-- An audience's build writes its device count and its Xandr ID: a planner never does.
GRANT INSERT (name, advertiser_id, audience_type_id, data_source_id, status, rebuild_schedule,
              ttl_length, ttl_unit, data_filter, demographic_filter, freewheel, meta),
      UPDATE (name, advertiser_id, audience_type_id, data_source_id, status, rebuild_schedule,
              ttl_length, ttl_unit, data_filter, demographic_filter, freewheel, meta),
      DELETE
   ON campaigns_audiences.audiences TO campaigns_planners;

-- Viewers read everything the audiences hold.
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns_audiences TO campaigns_viewers;

-- ---------------------------------------------------------------------------------------
-- How the interface names and reads the tables. Metadata is the owner's to write.
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
SELECT 'table', 'campaigns_audiences', t, NULL, k, to_jsonb(v)
  FROM (VALUES
    ('tags', 'display_name', 'Tags'), ('tags', 'display_column', 'title'),
    ('audience_types', 'display_name', 'Audience types'), ('audience_types', 'display_column', 'name'),
    ('data_sources', 'display_name', 'Data sources'), ('data_sources', 'display_column', 'title'),
    ('audiences', 'display_name', 'Audiences'), ('audiences', 'display_column', 'name')
  ) AS m(t, k, v);

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('schema', 'campaigns_audiences', NULL, NULL, 'display_name', '"Audiences"'),
  ('column', 'campaigns_audiences', 'audiences', 'ttl_length', 'display_name', '"Time to live"'),
  ('column', 'campaigns_audiences', 'audiences', 'ttl_unit', 'display_name', '"Unit"'),
  ('column', 'campaigns_audiences', 'audiences', 'last_device_count', 'views', '{"list": "show", "row": "readonly", "filter": "show"}'),
  -- The rules an audience is built from are the site's own words, drawn by the site's own
  -- renderer: the interface asks for a renderer by name and draws the rule as it is when
  -- the site has none.
  ('column', 'campaigns_audiences', 'audiences', 'data_filter', 'renderers', '{"list": "rule"}'),
  ('column', 'campaigns_audiences', 'audiences', 'demographic_filter', 'renderers', '{"list": "rule"}');
