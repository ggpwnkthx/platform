-- Demonstration rows for the campaigns example. Run after schema.sql, as the superuser.
-- Dates are written relative to now(). Some objectives have their terms changed after they
-- are made, so they have versions to show from the start.

INSERT INTO campaigns.tenants (title, role, notes) VALUES
  ('Northwind', 'tenant_northwind', 'The agency''s own book.'),
  ('Contoso', 'tenant_contoso', 'A reseller with accounts of its own.');
INSERT INTO campaigns.tenants (title, role, parent_id, notes)
SELECT 'Northwind West', 'tenant_northwind_west', id, 'The western region, seen by Northwind too.'
  FROM campaigns.tenants WHERE role = 'tenant_northwind';

INSERT INTO campaigns.advertisers (title, tenant_id, meta, freewheel)
SELECT a.title, t.id, a.meta, a.freewheel
  FROM (VALUES
    ('Fernway Outfitters', 'tenant_northwind', 'act_1029384756', 'FW-1001'),
    ('Harbor Dental', 'tenant_northwind_west', 'act_5566778899', NULL),
    ('Blue Mesa Motors', 'tenant_contoso', NULL, 'FW-2040')
  ) AS a(title, role, meta, freewheel)
  JOIN campaigns.tenants t ON t.role = a.role;

INSERT INTO campaigns.contracts (label, signed_on, notes) VALUES
  ('NW-2026-014 Fernway spring', current_date - 60, 'Spring outdoor push.'),
  ('NWW-2026-003 Harbor Dental', current_date - 20, NULL),
  ('CT-2026-101 Blue Mesa launch', current_date - 5, 'Model-year launch, two waves.');
INSERT INTO campaigns.contract_tenants (contract_id, tenant_id)
SELECT c.id, t.id FROM campaigns.contracts c JOIN campaigns.tenants t ON t.role = CASE
  WHEN c.label LIKE 'NW-%' THEN 'tenant_northwind'
  WHEN c.label LIKE 'NWW-%' THEN 'tenant_northwind_west'
  ELSE 'tenant_contoso' END;

INSERT INTO campaigns.contract_contacts (contract_id, person, duty)
SELECT c.id, p.person, p.duty FROM campaigns.contracts c
  JOIN (VALUES
    ('NW-2026-014 Fernway spring', 'alice@example.com', 'project manager'),
    ('NW-2026-014 Fernway spring', 'carol@example.com', 'designer'),
    ('NWW-2026-003 Harbor Dental', 'alice@example.com', 'ad ops'),
    ('CT-2026-101 Blue Mesa launch', 'bob@example.com', 'project manager')
  ) AS p(label, person, duty) ON p.label = c.label;

-- Budgets are left out: the trigger works each one out from the impressions and the CPM.
INSERT INTO campaigns.objectives (name, contract_id, advertiser_id, insight_prefix, cpm,
                                  starts_at, impressions_owed, periodicity, notes)
SELECT o.name, c.id, a.id, o.prefix, o.cpm, now() + o.starts, o.impressions, o.periodicity, o.notes
  FROM (VALUES
    ('Fernway trail awareness', 'NW-2026-014 Fernway spring', 'Fernway Outfitters', 'FW-AW', 12.50,
     interval '-45 days', 2000000::bigint, '0 0 1 * *', 'Opening flight.'),
    ('Fernway store visits', 'NW-2026-014 Fernway spring', 'Fernway Outfitters', 'FW-SV', 18.00,
     interval '-30 days', 800000, NULL, NULL),
    ('Harbor new patients', 'NWW-2026-003 Harbor Dental', 'Harbor Dental', 'HD-NP', 22.75,
     interval '-15 days', 400000, '0 0 * * 1', 'Weekly pacing.'),
    ('Blue Mesa test drives', 'CT-2026-101 Blue Mesa launch', 'Blue Mesa Motors', 'BM-TD', 15.00,
     interval '-3 days', 1200000, NULL, 'Wave one.'),
    ('Blue Mesa conquest', 'CT-2026-101 Blue Mesa launch', 'Blue Mesa Motors', NULL, NULL,
     interval '10 days', 500000, NULL, 'Waiting for a CPM.')
  ) AS o(name, label, advertiser, prefix, cpm, starts, impressions, periodicity, notes)
  JOIN campaigns.contracts c ON c.label = o.label
  JOIN campaigns.advertisers a ON a.title = o.advertiser;

-- Changes of terms are edits: each keeps the version it ends.
UPDATE campaigns.objectives SET impressions_owed = 2600000, notes = 'Raised after March results.'
 WHERE name = 'Fernway trail awareness';
UPDATE campaigns.objectives SET impressions_owed = 3000000, notes = 'Summer flight.'
 WHERE name = 'Fernway trail awareness';
UPDATE campaigns.objectives SET impressions_owed = 450000 WHERE name = 'Harbor new patients';
UPDATE campaigns.objectives SET impressions_owed = 1500000, notes = 'Wave two.'
 WHERE name = 'Blue Mesa test drives';

INSERT INTO campaigns.tags (title) VALUES
  ('hikers'), ('families'), ('in-market'), ('suv'), ('dental'), ('new movers'), ('competitor visitors'), ('loyalty');

INSERT INTO campaigns.audience_types (name, abbreviation, esqx) VALUES
  ('Geo-fenced visitors', 'GEO', true), ('Household match', 'HH', false), ('Lookalike', 'LAL', false);

INSERT INTO campaigns.data_sources (title, data_type, filtering) VALUES
  ('Foot traffic panel', 'devices', '{"fields": ["visit_count", "dwell_minutes"]}'),
  ('Household file', 'households', '{"fields": ["income_band", "home_owner"]}'),
  ('Places directory', 'places', '{"fields": ["category", "brand"]}');

INSERT INTO campaigns.audiences (name, advertiser_id, audience_type_id, data_source_id, ttl_length, ttl_unit,
                                 data_filter, last_device_count)
SELECT x.name, a.id, ty.id, ds.id, x.ttl, x.unit, x.filter::jsonb, x.devices
  FROM (VALUES
    ('Trailhead visitors', 'Fernway Outfitters', 'GEO', 'Foot traffic panel', 3, 'months', '{"visit_count": {">=": 2}}', 184220),
    ('Outdoor families', 'Fernway Outfitters', 'HH', 'Household file', 6, 'months', NULL, 92110),
    ('New movers near clinics', 'Harbor Dental', 'HH', 'Household file', 30, 'days', '{"home_owner": true}', 12890),
    ('Rival lot visitors', 'Blue Mesa Motors', 'GEO', 'Foot traffic panel', 2, 'weeks', NULL, 40551),
    ('SUV intenders', 'Blue Mesa Motors', 'LAL', NULL, 1, 'months', NULL, NULL)
  ) AS x(name, advertiser, type, source, ttl, unit, filter, devices)
  JOIN campaigns.advertisers a ON a.title = x.advertiser
  JOIN campaigns.audience_types ty ON ty.abbreviation = x.type
  LEFT JOIN campaigns.data_sources ds ON ds.title = x.source;

INSERT INTO campaigns.audience_tags (audience_id, tag_id)
SELECT au.id, t.id FROM (VALUES
    ('Trailhead visitors', 'hikers'), ('Trailhead visitors', 'loyalty'),
    ('Outdoor families', 'families'), ('Outdoor families', 'hikers'),
    ('New movers near clinics', 'new movers'), ('New movers near clinics', 'dental'),
    ('Rival lot visitors', 'competitor visitors'), ('Rival lot visitors', 'in-market'),
    ('SUV intenders', 'suv'), ('SUV intenders', 'in-market')
  ) AS x(audience, tag)
  JOIN campaigns.audiences au ON au.name = x.audience
  JOIN campaigns.tags t ON t.title = x.tag;

INSERT INTO campaigns.objective_audiences (objective_id, audience_id)
SELECT o.id, au.id
  FROM campaigns.objectives o
  JOIN campaigns.audiences au ON au.advertiser_id = o.advertiser_id;

INSERT INTO campaigns.geoframes (external_id, title, source, street, city, state, zip_code, polygon)
SELECT g.id, g.title, 'demo', g.street, g.city, g.state, g.zip,
       jsonb_build_object('type', 'FeatureCollection', 'features', jsonb_build_array(jsonb_build_object(
         'type', 'Feature', 'properties', '{}'::jsonb, 'geometry', jsonb_build_object(
           'type', 'Polygon', 'coordinates', jsonb_build_array(jsonb_build_array(
             jsonb_build_array(g.lon, g.lat), jsonb_build_array(g.lon + 0.002, g.lat),
             jsonb_build_array(g.lon + 0.002, g.lat + 0.002), jsonb_build_array(g.lon, g.lat + 0.002),
             jsonb_build_array(g.lon, g.lat)))))))
  FROM (VALUES
    ('FW~10001', 'Fernway Boulder', '1200 Pearl St', 'Boulder', 'co', '80302', -105.28, 40.02),
    ('FW~10002', 'Fernway Denver', '400 Larimer St', 'Denver', 'CO', '80202', -104.99, 39.75),
    ('RE~20001', 'Ridge Gear Boulder', '28th St & Canyon', 'Boulder', 'CO', '80301', -105.26, 40.01),
    ('222-222@5yv-j8g-y5f', 'Harbor Dental Seattle', '901 5th Ave', 'Seattle', 'WA', '98164', -122.33, 47.61),
    ('BM~30001', 'Blue Mesa Phoenix', '7700 Camelback Rd', 'Phoenix', 'AZ', '85251', -111.92, 33.50),
    ('RV~30002', 'Rival Motors Phoenix', '7900 Camelback Rd', 'Phoenix', 'AZ', '85251', -111.91, 33.50)
  ) AS g(id, title, street, city, state, zip, lon, lat);

INSERT INTO campaigns.markets (title, advertiser_id)
SELECT m.title, a.id FROM (VALUES
    ('Front Range', 'Fernway Outfitters'), ('Puget Sound', 'Harbor Dental'), ('Valley of the Sun', 'Blue Mesa Motors')
  ) AS m(title, advertiser) JOIN campaigns.advertisers a ON a.title = m.advertiser;
INSERT INTO campaigns.market_owned (market_id, geoframe_id)
SELECT m.id, g.id FROM campaigns.markets m JOIN campaigns.geoframes g ON (m.title, g.external_id) IN
  (('Front Range', 'FW~10001'), ('Front Range', 'FW~10002'), ('Puget Sound', '222-222@5yv-j8g-y5f'),
   ('Valley of the Sun', 'BM~30001'));
INSERT INTO campaigns.market_competitors (market_id, geoframe_id)
SELECT m.id, g.id FROM campaigns.markets m JOIN campaigns.geoframes g ON (m.title, g.external_id) IN
  (('Front Range', 'RE~20001'), ('Valley of the Sun', 'RV~30002'));

INSERT INTO campaigns.address_lists (title, tenant_id, addresses)
SELECT l.title, t.id, l.addresses FROM (VALUES
    ('Northwind do-not-mail', 'tenant_northwind', ARRAY['12 Elm St, Boulder, CO 80302', '88 Oak Ave, Denver, CO 80203']),
    ('Contoso employees', 'tenant_contoso', ARRAY['7700 Camelback Rd, Phoenix, AZ 85251'])
  ) AS l(title, role, addresses) JOIN campaigns.tenants t ON t.role = l.role;

INSERT INTO campaigns.matchbacks (name, household_totals, breakdowns) VALUES
  ('Fernway spring sales lift', true, '[["region"], ["channel", "store"]]'),
  ('Blue Mesa showroom visits', false, '[["model"]]');
INSERT INTO campaigns.matchback_objectives (matchback_id, objective_id)
SELECT mb.id, o.id FROM campaigns.matchbacks mb JOIN campaigns.objectives o ON
  (mb.name, o.name) IN (('Fernway spring sales lift', 'Fernway store visits'),
                        ('Fernway spring sales lift', 'Fernway trail awareness'),
                        ('Blue Mesa showroom visits', 'Blue Mesa test drives'));
INSERT INTO campaigns.matchback_blacklists (matchback_id, address_list_id)
SELECT mb.id, l.id FROM campaigns.matchbacks mb JOIN campaigns.address_lists l ON
  (mb.name, l.title) IN (('Fernway spring sales lift', 'Northwind do-not-mail'),
                         ('Blue Mesa showroom visits', 'Contoso employees'));
INSERT INTO campaigns.matchback_omitted_audiences (matchback_id, audience_id)
SELECT mb.id, au.id FROM campaigns.matchbacks mb JOIN campaigns.audiences au ON
  (mb.name, au.name) = ('Blue Mesa showroom visits', 'Rival lot visitors');
