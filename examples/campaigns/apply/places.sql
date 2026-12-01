-- Campaigns: the places, written as PostgreSQL.
--
-- The places an advertiser is in and the competitors it watches beside them, drawn with
-- PostGIS. The places themselves are shared by every tenant, and come from a data
-- provider; the markets belong to an advertiser, which is in the core schema, so they are
-- seen through it. The boundary is a real one: this schema has an owner group of its own,
-- and its rows are the ones that curate the provider's data.
--
-- Run once, as the server's superuser, after apply/roles.sql and apply/campaigns.sql.

-- PostGIS: the server must have it, and only a superuser may create it. It is everyone's
-- to use, in the public schema.
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE SCHEMA campaigns_places AUTHORIZATION campaigns_places_admins;
COMMENT ON SCHEMA campaigns_places IS 'The places an advertiser is in, and the competitors it watches.';

-- Everything below is made by the group that owns the schema, so the group owns it.
SET ROLE campaigns_places_admins;

-- ---------------------------------------------------------------------------------------
-- Geoframes: places, drawn as one boundary each. Shared; a planner may only report an issue.
SELECT platform.create_table('campaigns_places', 'geoframes');
ALTER TABLE campaigns_places.geoframes
  ADD COLUMN external_id text NOT NULL UNIQUE
    CONSTRAINT geoframes_external_id_check CHECK (
      external_id ~* '^([A-Z0-9]{1,3}~[0-9]{5,6}|[0-9a-z]{3,4}-[0-9a-z]{3,4}@[0-9a-z]{3,4}-[0-9a-z]{3,4}-[0-9a-z]{3,4})$'),
  ADD COLUMN title text NOT NULL,
  ADD COLUMN source text,
  ADD COLUMN street text,
  ADD COLUMN city text,
  ADD COLUMN state text,
  ADD COLUMN zip_code text,
  ADD COLUMN boundary geometry(MultiPolygon, 4326) NOT NULL
    CONSTRAINT geoframes_boundary_check CHECK (ST_IsValid(boundary)),
  ADD COLUMN acres numeric GENERATED ALWAYS AS (
    round((ST_Area(boundary::geography) / 4046.8564224)::numeric, 2)) STORED,
  ADD COLUMN issue_detail text,
  ADD COLUMN label text GENERATED ALWAYS AS (
    title || ' - ' || coalesce(street, '') || ', ' || coalesce(city, '') || ', '
      || coalesce(state, '') || ' ' || coalesce(zip_code, '')) STORED;
COMMENT ON COLUMN campaigns_places.geoframes.external_id IS
  'An ESQID (EF~17672, 01~00027) or a Placekey (222-222@5r6-t8m-73q): six groups of three or four characters.';
COMMENT ON COLUMN campaigns_places.geoframes.boundary IS
  'The ground the place covers: one or more polygons, in longitude and latitude (WGS 84).';
COMMENT ON COLUMN campaigns_places.geoframes.issue_detail IS 'What is wrong with the polygon, for the data provider.';
CREATE INDEX ON campaigns_places.geoframes (state, city);
CREATE INDEX ON campaigns_places.geoframes USING gist (boundary);
CREATE POLICY everyone ON campaigns_places.geoframes USING (true);
CREATE FUNCTION campaigns_places.tidy_address() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW.street := nullif(btrim(NEW.street), '');
  NEW.city := nullif(btrim(NEW.city), '');
  NEW.state := nullif(upper(btrim(NEW.state)), '');
  NEW.zip_code := nullif(btrim(NEW.zip_code), '');
  RETURN NEW;
END $$;
CREATE TRIGGER tidy BEFORE INSERT OR UPDATE ON campaigns_places.geoframes
  FOR EACH ROW EXECUTE FUNCTION campaigns_places.tidy_address();
-- A provider sends a place as a GeoJSON FeatureCollection: its polygons are one boundary.
CREATE FUNCTION campaigns_places.boundary_of(collection jsonb) RETURNS geometry
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT ST_Multi(ST_Collect(ARRAY(
    SELECT ST_GeomFromGeoJSON(feature -> 'geometry')
      FROM jsonb_array_elements(collection -> 'features') AS feature)))
$$;

-- Markets: an advertiser's own places and its competitors'. The advertiser is in the core
-- schema, and its own policy says whose rows it is.
SELECT platform.create_table('campaigns_places', 'markets');
ALTER TABLE campaigns_places.markets
  ADD COLUMN title text NOT NULL,
  ADD COLUMN advertiser_id uuid NOT NULL REFERENCES campaigns.advertisers ON DELETE CASCADE,
  ADD COLUMN status boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT markets_title_per_advertiser UNIQUE (advertiser_id, title);
CREATE POLICY advertiser ON campaigns_places.markets
  USING (advertiser_id IN (SELECT id FROM campaigns.advertisers))
  WITH CHECK (advertiser_id IN (SELECT id FROM campaigns.advertisers));

SELECT platform.create_table('campaigns_places', 'market_owned');
ALTER TABLE campaigns_places.market_owned
  ADD COLUMN market_id uuid NOT NULL REFERENCES campaigns_places.markets ON DELETE CASCADE,
  ADD COLUMN geoframe_id uuid NOT NULL REFERENCES campaigns_places.geoframes ON DELETE CASCADE,
  ADD CONSTRAINT market_owned_pair UNIQUE (market_id, geoframe_id);
CREATE POLICY market ON campaigns_places.market_owned
  USING (market_id IN (SELECT id FROM campaigns_places.markets));

SELECT platform.create_table('campaigns_places', 'market_competitors');
ALTER TABLE campaigns_places.market_competitors
  ADD COLUMN market_id uuid NOT NULL REFERENCES campaigns_places.markets ON DELETE CASCADE,
  ADD COLUMN geoframe_id uuid NOT NULL REFERENCES campaigns_places.geoframes ON DELETE CASCADE,
  ADD CONSTRAINT market_competitors_pair UNIQUE (market_id, geoframe_id);
CREATE POLICY market ON campaigns_places.market_competitors
  USING (market_id IN (SELECT id FROM campaigns_places.markets));

RESET ROLE;

-- ---------------------------------------------------------------------------------------
-- Rights. Grants say which tables and columns; the policies above say which rows.
GRANT USAGE ON SCHEMA campaigns_places TO campaigns_planners, campaigns_viewers;
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns_places TO campaigns_planners;

-- Planners plan the markets: whose places they hold and which competitors they watch.
GRANT INSERT, UPDATE, DELETE ON
  campaigns_places.markets, campaigns_places.market_owned, campaigns_places.market_competitors
  TO campaigns_planners;
-- A planner may report what is wrong with a place, and change nothing else of it.
GRANT UPDATE (issue_detail) ON campaigns_places.geoframes TO campaigns_planners;

-- Viewers read everything the places hold.
GRANT SELECT ON ALL TABLES IN SCHEMA campaigns_places TO campaigns_viewers;

-- ---------------------------------------------------------------------------------------
-- How the interface names and reads the tables. Metadata is the owner's to write.
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
SELECT 'table', 'campaigns_places', t, NULL, k, to_jsonb(v)
  FROM (VALUES
    ('geoframes', 'display_name', 'Geoframes'), ('geoframes', 'display_column', 'label'),
    ('markets', 'display_name', 'Markets'), ('markets', 'display_column', 'title')
  ) AS m(t, k, v);

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('schema', 'campaigns_places', NULL, NULL, 'display_name', '"Places"'),
  ('column', 'campaigns_places', 'geoframes', 'external_id', 'display_name', '"External ID"'),
  -- A boundary is drawn by the site's own renderer: a thumbnail in a list, a drawing and its
  -- GeoJSON in a row. Where the site has none, it is drawn as GeoJSON.
  ('column', 'campaigns_places', 'geoframes', 'boundary', 'views', '{"list": "show", "row": "show", "filter": "hide"}'),
  ('column', 'campaigns_places', 'geoframes', 'boundary', 'renderers', '{"list": "shape", "row": {"renderer": "shape", "options": {"size": "large"}}}'),
  ('column', 'campaigns_places', 'geoframes', 'label', 'views', '{"list": "hide", "row": "readonly", "filter": "show"}');
