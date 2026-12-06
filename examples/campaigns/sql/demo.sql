-- Demonstration rows for the campaigns example. Run after the schemas, as the superuser.
--
-- Every company here is made up: the advertisers, their markets, the places those markets
-- hold and their competitors. So are the accounts they are bought on, and the names of the
-- data provider the places come from. The addresses and the shapes of the places are the
-- real ones of the project this example is modelled on, with their trailing spaces trimmed.
-- The rest — the contracts, the objectives and their terms, the audiences, the matchbacks —
-- is written for the demo, and hangs on those rows: every objective belongs to an advertiser
-- that runs the places the audiences are built from.
--
-- Dates are written relative to now(). Some objectives have their terms changed after they
-- are made, so they have versions to show from the start.

INSERT INTO campaigns.tenants (title, role, notes) VALUES
  ('Northwind', 'tenant_northwind', 'The agency''s own book.'),
  ('Contoso', 'tenant_contoso', 'A reseller with accounts of its own.');
INSERT INTO campaigns.tenants (title, role, parent_id, notes)
SELECT 'Northwind West', 'tenant_northwind_west', id, 'The western region, seen by Northwind too.'
  FROM campaigns.tenants WHERE role = 'tenant_northwind';

-- The advertisers, with the accounts they are bought on. A meta account is act_ and digits;
-- freewheel is the identifier that platform uses. Both are made up here.
INSERT INTO campaigns.advertisers (title, tenant_id, meta, freewheel)
SELECT a.title, t.id, a.meta, a.freewheel
  FROM (VALUES
    ('Quillon Home Furnishings', 'tenant_northwind', 'act_9865702968599779', '15216'),
    ('Cascadia Closet Works', 'tenant_northwind', 'act_2544011364719891', '40892'),
    ('Hollis TV & Appliance', 'tenant_northwind_west', 'act_7657208420934006', '69172'),
    ('Tumbleweed Rent-to-Own', 'tenant_northwind_west', 'act_1416833752982020', NULL),
    ('Summit Ridge Furniture Warehouse', 'tenant_northwind_west', 'act_6715229124221043', '71757'),
    ('Red Mesa Mattress Ventures', 'tenant_contoso', 'act_5937456808487087', '96730'),
    ('Crown Rental Co.', 'tenant_contoso', 'act_0859216400714120', '99971'),
    ('Ironbark Freight Furniture and Mattress', 'tenant_contoso', NULL, '56626')
  ) AS a(title, role, meta, freewheel)
  JOIN campaigns.tenants t ON t.role = a.role;

INSERT INTO campaigns.contracts (label, signed_on, notes) VALUES
  ('NW-2026-014 Quillon spring', current_date - 60, 'Spring push in Phoenix and Portland.'),
  ('NW-2026-021 Closets Portland', current_date - 45, 'The closet line, Portland market only.'),
  ('NWW-2026-003 Hollis holiday run', current_date - 20, 'Appliance run through the Phoenix stores.'),
  ('CT-2026-101 Mattress launch', current_date - 5, 'Launch across the Tulsa and Lakeland markets.');
INSERT INTO campaigns.contract_tenants (contract_id, tenant_id)
SELECT c.id, t.id FROM campaigns.contracts c JOIN campaigns.tenants t ON t.role = CASE
  WHEN c.label LIKE 'NW-%' THEN 'tenant_northwind'
  WHEN c.label LIKE 'NWW-%' THEN 'tenant_northwind_west'
  ELSE 'tenant_contoso' END;

-- The contracts' contacts are people: dev/people.sql gives the dev mode its own.

-- Budgets are left out: the trigger works each one out from the impressions and the CPM.
INSERT INTO campaigns.objectives (name, contract_id, advertiser_id, insight_prefix, cpm,
                                  starts_at, impressions_owed, periodicity, notes)
SELECT o.name, c.id, a.id, o.prefix, o.cpm, now() + o.starts, o.impressions, o.periodicity, o.notes
  FROM (VALUES
    ('Quillon Furnishings Phoenix spring', 'NW-2026-014 Quillon spring', 'Quillon Home Furnishings', 'QF-PHX', 12.50,
     interval '-45 days', 2000000::bigint, '0 0 1 * *', 'Opening flight.'),
    ('Quillon Furnishings Portland trail', 'NW-2026-014 Quillon spring', 'Quillon Home Furnishings', 'QF-PDX', 18.00,
     interval '-30 days', 800000, NULL, NULL),
    ('Closets Portland remodel', 'NW-2026-021 Closets Portland', 'Cascadia Closet Works', 'CCW-PDX', 22.75,
     interval '-15 days', 400000, '0 0 * * 1', 'Weekly pacing.'),
    ('Hollis holiday appliance run', 'NWW-2026-003 Hollis holiday run', 'Hollis TV & Appliance', 'HT-HOL', 15.00,
     interval '-3 days', 1200000, NULL, 'Wave one.'),
    ('Tumbleweed trade-in test', 'NWW-2026-003 Hollis holiday run', 'Tumbleweed Rent-to-Own', 'TR-TI', NULL,
     interval '10 days', 500000, NULL, 'Waiting for a CPM.'),
    ('Summit Ridge Colorado clearance', 'NWW-2026-003 Hollis holiday run', 'Summit Ridge Furniture Warehouse', 'SRF-CLR', 9.75,
     interval '-20 days', 300000, NULL, 'Clearance in the Colorado market.'),
    ('Tulsa mattress launch', 'CT-2026-101 Mattress launch', 'Red Mesa Mattress Ventures', 'RMM-TUL', 14.25,
     interval '-25 days', 1750000, '0 0 1 * *', 'Launch wave.'),
    ('Crown Rental Lakeland clearance', 'CT-2026-101 Mattress launch', 'Crown Rental Co.', 'CRC-LAK', 11.50,
     interval '-10 days', 600000, NULL, NULL),
    ('Virginia Beach freight test', 'CT-2026-101 Mattress launch', 'Ironbark Freight Furniture and Mattress', 'IF-VB', NULL,
     interval '5 days', 250000, NULL, 'Waiting for a CPM.')
  ) AS o(name, label, advertiser, prefix, cpm, starts, impressions, periodicity, notes)
  JOIN campaigns.contracts c ON c.label = o.label
  JOIN campaigns.advertisers a ON a.title = o.advertiser;

-- Changes of terms are edits: each keeps the version it ends.
UPDATE campaigns.objectives SET impressions_owed = 2600000, notes = 'Raised after the March results.'
 WHERE name = 'Quillon Furnishings Phoenix spring';
UPDATE campaigns.objectives SET impressions_owed = 3000000, notes = 'Summer flight.'
 WHERE name = 'Quillon Furnishings Phoenix spring';
UPDATE campaigns.objectives SET impressions_owed = 450000 WHERE name = 'Closets Portland remodel';
UPDATE campaigns.objectives SET impressions_owed = 1500000, notes = 'Wave two.'
 WHERE name = 'Hollis holiday appliance run';
UPDATE campaigns.objectives SET impressions_owed = 750000, notes = 'Raised after the August numbers.'
 WHERE name = 'Crown Rental Lakeland clearance';

INSERT INTO audiences.tags (title) VALUES
  ('mattress'), ('sofa'), ('appliance'), ('electronics'), ('families'), ('new movers'),
  ('competitor visitors'), ('in-market'), ('loyalty'), ('clearance'), ('trade-in'), ('high income');

INSERT INTO audiences.audience_types (name, abbreviation, esqx) VALUES
  ('Geo-fenced visitors', 'GEO', true), ('Household match', 'HH', false), ('Lookalike', 'LAL', false);

INSERT INTO audiences.data_sources (title, data_type, filtering) VALUES
  ('Foot traffic panel', 'devices', '{"fields": ["visit_count", "dwell_minutes"]}'),
  ('Household file', 'households', '{"fields": ["income_band", "home_owner"]}'),
  ('Places directory', 'places', '{"fields": ["category", "brand"]}');

-- The audiences of each advertiser. An audience carries the accounts of its advertiser, and
-- the device count the build last wrote.
INSERT INTO audiences.audiences (name, advertiser_id, audience_type_id, data_source_id, ttl_length, ttl_unit,
                                 data_filter, demographic_filter, freewheel, meta, last_device_count)
SELECT x.name, a.id, ty.id, ds.id, x.ttl, x.unit, x.filter::jsonb, x.demo::jsonb, a.freewheel, a.meta, x.devices
  FROM (VALUES
    ('Quillon Furnishings store visitors', 'Quillon Home Furnishings', 'GEO', 'Foot traffic panel', 3, 'months',
     '{"visit_count": {">=": 2}}', NULL, 184220),
    ('Phoenix new movers', 'Quillon Home Furnishings', 'HH', 'Household file', 6, 'months',
     NULL, '{"moved_within": "90 days"}', 92110),
    ('Portland remodel households', 'Cascadia Closet Works', 'HH', 'Household file', 30, 'days',
     '{"home_owner": true}', NULL, 12890),
    ('Bell Road appliance shoppers', 'Hollis TV & Appliance', 'GEO', 'Foot traffic panel', 2, 'weeks',
     NULL, NULL, 40551),
    ('Rent-to-own intenders', 'Tumbleweed Rent-to-Own', 'LAL', NULL, 1, 'months',
     NULL, NULL, NULL),
    ('Colorado clearance shoppers', 'Summit Ridge Furniture Warehouse', 'GEO', 'Places directory', 3, 'months',
     '{"category": "furniture"}', NULL, 33120),
    ('Tulsa mattress shoppers', 'Red Mesa Mattress Ventures', 'GEO', 'Foot traffic panel', 3, 'months',
     '{"visit_count": {">=": 2}}', NULL, 96240),
    ('Lakeland renter households', 'Crown Rental Co.', 'HH', 'Household file', 1, 'months',
     NULL, '{"tenure": "rent"}', 18760),
    ('Virginia Beach furniture shoppers', 'Ironbark Freight Furniture and Mattress', 'GEO', 'Foot traffic panel', 2, 'weeks',
     NULL, NULL, 22440)
  ) AS x(name, advertiser, type, source, ttl, unit, filter, demo, devices)
  JOIN campaigns.advertisers a ON a.title = x.advertiser
  JOIN audiences.audience_types ty ON ty.abbreviation = x.type
  LEFT JOIN audiences.data_sources ds ON ds.title = x.source;

INSERT INTO audiences.audience_tags (audience_id, tag_id)
SELECT au.id, t.id FROM (VALUES
    ('Quillon Furnishings store visitors', 'sofa'), ('Quillon Furnishings store visitors', 'families'),
    ('Quillon Furnishings store visitors', 'in-market'),
    ('Phoenix new movers', 'new movers'), ('Phoenix new movers', 'sofa'),
    ('Phoenix new movers', 'competitor visitors'),
    ('Portland remodel households', 'new movers'), ('Portland remodel households', 'high income'),
    ('Portland remodel households', 'families'),
    ('Bell Road appliance shoppers', 'appliance'), ('Bell Road appliance shoppers', 'electronics'),
    ('Bell Road appliance shoppers', 'in-market'),
    ('Rent-to-own intenders', 'clearance'), ('Rent-to-own intenders', 'trade-in'),
    ('Rent-to-own intenders', 'in-market'),
    ('Colorado clearance shoppers', 'clearance'), ('Colorado clearance shoppers', 'sofa'),
    ('Colorado clearance shoppers', 'competitor visitors'),
    ('Tulsa mattress shoppers', 'mattress'), ('Tulsa mattress shoppers', 'competitor visitors'),
    ('Tulsa mattress shoppers', 'families'),
    ('Lakeland renter households', 'mattress'), ('Lakeland renter households', 'loyalty'),
    ('Lakeland renter households', 'in-market'),
    ('Virginia Beach furniture shoppers', 'sofa'), ('Virginia Beach furniture shoppers', 'appliance'),
    ('Virginia Beach furniture shoppers', 'competitor visitors')
  ) AS x(audience, tag)
  JOIN audiences.audiences au ON au.name = x.audience
  JOIN audiences.tags t ON t.title = x.tag;

INSERT INTO audiences.objective_audiences (objective_id, audience_id)
SELECT o.id, au.id
  FROM campaigns.objectives o
  JOIN audiences.audiences au ON au.advertiser_id = o.advertiser_id;

-- The places: the frames of the project this example is modelled on, with the polygons they
-- are drawn from, under names of their own. The source is Placegrid for the places that came
-- from it and ESQ for the rest. Two frames are in no market: one nobody has claimed, and
-- one a data provider has an issue with.
-- A provider's FeatureCollection is drawn as one boundary.
INSERT INTO places.geoframes (external_id, title, source, street, city, state, zip_code, boundary, issue_detail)
SELECT external_id, title, source, street, city, state, zip_code, places.boundary_of(polygon::jsonb), issue_detail
  FROM (VALUES
  ('EF~34273', 'Quillon Home Furnishings', 'ESQ', '10165 W McDowell Road', 'Avondale', 'AZ', '85392', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.2796204192583, 33.46322471570346], [-112.2796080176192, 33.46283009100776], [-112.2794025047438, 33.4628360030015], [-112.2793794731285, 33.4628360030015], [-112.27937415814, 33.46280939902664], [-112.2791934485427, 33.46281383302298], [-112.2791952202054, 33.46284339299353], [-112.2790091956196, 33.46284634898998], [-112.2790215972587, 33.4632335836535], [-112.2792767166905, 33.46322914967858], [-112.2792784883532, 33.46325723151581], [-112.2794840012289, 33.46324984155956], [-112.2794822295662, 33.46322471570346], [-112.2796204192583, 33.46322471570346]]]}}]}'::jsonb, NULL),
  ('EF~34312', 'Quillon Home Furnishings', 'ESQ', '5735 W Bell Rd', 'Glendale', 'AZ', '85308', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.183296107017, 33.63690494190317], [-112.1827540503435, 33.63690941019175], [-112.1827647841388, 33.63619001266311], [-112.1833014739149, 33.63618554433661], [-112.183296107017, 33.63690494190317]]]}}]}'::jsonb, NULL),
  ('EF~34319', 'Quillon Home Furnishings', 'ESQ', '1314-1 East Florence Boulevard', 'Casa Grande', 'AZ', '85122', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-111.7308911939981, 32.88118017965877], [-111.730515511155, 32.88117116543563], [-111.7304994104618, 32.88061228182032], [-111.7309448629756, 32.88060326753941], [-111.7309663305667, 32.88095482380908], [-111.7308911939981, 32.88118017965877]]]}}]}'::jsonb, NULL),
  ('EF~34320', 'Quillon Home Furnishings', 'ESQ', '3807 South Gilbert Road', 'Gilbert', 'AZ', '85297', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-111.7869261510496, 33.28109193996531], [-111.7861211163859, 33.2810874533003], [-111.7861157494881, 33.28069262588485], [-111.7869368848453, 33.28067467914197], [-111.7869261510496, 33.28109193996531]]]}}]}'::jsonb, NULL),
  ('EF~00499', 'Summit Ridge Furniture Warehouse', 'ESQ', '4700 S Power Rd', 'Gilbert', 'AZ', '85296', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-111.6910457611084, 33.33223589341554], [-111.6910457611084, 33.33151877648962], [-111.6907185316086, 33.33152774048763], [-111.6907185316086, 33.32937635451408], [-111.6891574859619, 33.32939428295001], [-111.6885298490524, 33.32970354788956], [-111.6885834932327, 33.3322314114531], [-111.6910457611084, 33.33223589341554]]]}}]}'::jsonb, NULL),
  ('EF~01298', 'Alder HomeStore', 'ESQ', '1479 N Dysart Rd', 'Avondale', 'AZ', '85323', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.3390392959118, 33.45451979454423], [-112.3390339314938, 33.45434188683826], [-112.3390567302704, 33.45434076792072], [-112.3390862345695, 33.45433181657984], [-112.3391063511371, 33.45431838956679], [-112.3391264677048, 33.45429265445264], [-112.3391318321228, 33.45427027608629], [-112.3391331732273, 33.45424901663291], [-112.3391264677048, 33.45422440041725], [-112.3391036689281, 33.45420761662981], [-112.3390808701515, 33.45419418959752], [-112.3390567302704, 33.45418747608061], [-112.3390460014343, 33.45418300040239], [-112.3390513658524, 33.45400173523971], [-112.3382923007011, 33.45399837847388], [-112.3382869362831, 33.45451755671371], [-112.3390392959118, 33.45451979454423]]]}}]}'::jsonb, NULL),
  ('EF~01410', 'Loft & Lane Furniture', 'ESQ', '6600 W Latham St', 'Phoenix', 'AZ', '85043', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.1974682807922, 33.46180922092292], [-112.2011268138885, 33.46176894335132], [-112.2019502520561, 33.46157426815808], [-112.201931476593, 33.46060536098138], [-112.2016713023186, 33.46060088563442], [-112.2011214494705, 33.46082465269927], [-112.1974763274193, 33.46080451368707], [-112.1974682807922, 33.46180922092292]]]}}]}'::jsonb, NULL),
  ('EF~33479', 'Bram''s Discount Furniture', 'ESQ', '2650 E Germann Rd', 'Chandler', 'AZ', '85286', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-111.7952687282799, 33.28111399857363], [-111.7947071972593, 33.28111267994042], [-111.7947087745938, 33.28171397453666], [-111.7952671509459, 33.28170738141654], [-111.7952687282799, 33.28111399857363]]]}}]}'::jsonb, NULL),
  ('EF~34290', 'Quillon Home Furnishings', 'ESQ', '10015 Southeast Stark Street', 'Portland', 'OR', '97216', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.5606297963249, 45.52007251015917], [-122.560120176612, 45.52005747563879], [-122.5601040833577, 45.52020406204264], [-122.559964608489, 45.52019654480048], [-122.5600289815053, 45.51958012752272], [-122.5605010502921, 45.51958012752272], [-122.5606727116689, 45.51958012752272], [-122.5606297963249, 45.52007251015917]]]}}]}'::jsonb, NULL),
  ('EF~34291', 'Quillon Home Furnishings', 'ESQ', '10487 Southwest Cascade Avenue', 'Tigard', 'OR', '97223', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.7825954601489, 45.444879303921], [-122.7825793668947, 45.44442766417578], [-122.7831587240418, 45.44441260945553], [-122.783169452878, 45.44485295836861], [-122.7825954601489, 45.444879303921]]]}}]}'::jsonb, NULL),
  ('EF~34292', 'Quillon Home Furnishings', 'ESQ', '1100 North Hayden Meadows Dr', 'Portland', 'OR', '97217', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.6781064461105, 45.59590132374109], [-122.6775270889634, 45.59629919977607], [-122.6770818422668, 45.59638553099617], [-122.6767867992751, 45.59576619538964], [-122.6774305294387, 45.59559728449247], [-122.6781064461105, 45.59590132374109]]]}}]}'::jsonb, NULL),
  ('EF~34293', 'Quillon Home Furnishings', 'ESQ', '4040 Market Street Northeast', 'Salem', 'OR', '97301', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.9826648958391, 44.9500392556717], [-122.9821552761262, 44.95005444175965], [-122.9821284540361, 44.94929892900367], [-122.9827078111835, 44.94928753928795], [-122.9827185400194, 44.95003166262623], [-122.9826648958391, 44.9500392556717]]]}}]}'::jsonb, NULL),
  ('EF~17297', 'Alder HomeStore', 'ESQ', '11421 SE 82nd Ave', 'Happy Valley', 'OR', '97086', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.5796341896057, 45.44078362946011], [-122.5805729627609, 45.44074787218297], [-122.5808224081993, 45.440576613331], [-122.5808116793633, 45.44035265866325], [-122.5794598460197, 45.44035077668749], [-122.5794517993927, 45.44061237071665], [-122.5796341896057, 45.44078362946011]]]}}]}'::jsonb, NULL),
  ('EF~26577', 'Jasper Ridge Furniture', 'ESQ', '14255 SW Pacific Hwy', 'Tigard', 'OR', '97224', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.7891683578491, 45.41821063512379], [-122.789865732193, 45.41746130992008], [-122.789514362812, 45.41730880784421], [-122.7892273664474, 45.41735211094466], [-122.7887338399887, 45.4178698628343], [-122.7887767553329, 45.41803365971631], [-122.7891683578491, 45.41821063512379]]]}}]}'::jsonb, NULL),
  ('EF~28986', 'Front Range Mattress', 'ESQ', '3540 Commercial St SE', 'Salem', 'OR', '97302', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-123.0401292443275, 44.90384136956231], [-123.040125221014, 44.90362859284995], [-123.0394157767296, 44.90363334233871], [-123.0394157767296, 44.9038461190335], [-123.0401292443275, 44.90384136956231]]]}}]}'::jsonb, NULL),
  ('EF~34331', 'Jasper Ridge Furniture & Mattress', 'ESQ', '40 NW Burnside Rd', 'Gresham', 'OR', '97030', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.4321364207646, 45.50855365631571], [-122.4321364207646, 45.50840934613447], [-122.4320828248923, 45.50840934613447], [-122.4320771832218, 45.50806734929608], [-122.4313719743765, 45.50806734929608], [-122.4313719743765, 45.50819584546176], [-122.4311716950647, 45.50819189173782], [-122.4311716950647, 45.50840539242554], [-122.4312365742785, 45.50840341557156], [-122.431233753443, 45.50855167946634], [-122.4321364207646, 45.50855365631571]]]}}]}'::jsonb, NULL),
  ('EF~32033', 'Cascadia Closet Works', 'ESQ', '1235 W Burnside St', 'Portland', 'OR', '97209', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.6840220286597, 45.52305025697387], [-122.6838183839685, 45.52305146610962], [-122.6838270129805, 45.52315907907308], [-122.6840289318647, 45.52315545167306], [-122.6840220286597, 45.52305025697387]]]}}]}'::jsonb, NULL),
  ('EF~32034', 'Cascadia Closet Works', 'ESQ', '937 NW Newport Ave', 'Bend', 'OR', '97703', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-121.3261046307687, 44.06223860329771], [-121.326001082623, 44.06224108356867], [-121.3259993568204, 44.06212699100857], [-121.3261046307687, 44.06212451073327], [-121.3261046307687, 44.06223860329771]]]}}]}'::jsonb, NULL),
  ('EF~32858', 'Cascadia Closet Works', 'ESQ', '22000 Willamette Dr', 'West Linn', 'OR', '97068', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.6126445694496, 45.36614313480675], [-122.6123737590632, 45.36624164032514], [-122.6123372668835, 45.36618901411077], [-122.6126080772699, 45.36609320728687], [-122.6126445694496, 45.36614313480675]]]}}]}'::jsonb, NULL),
  ('EF~31755', 'Closet Foundry', 'ESQ', '19824 SW Teton Ave', 'Tualatin', 'OR', '97062', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.7813245918056, 45.37664971187715], [-122.7813162111929, 45.37626706181877], [-122.7816313222244, 45.37627059398471], [-122.7816363505918, 45.37665559878127], [-122.7813245918056, 45.37664971187715]]]}}]}'::jsonb, NULL),
  ('EF~31757', 'Closets by Blueprint', 'ESQ', '1815 NW 169th Pl', 'Beaverton', 'OR', '97006', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-122.8528630927755, 45.53165433416294], [-122.8533109774435, 45.53164410318482], [-122.8533158457551, 45.53181802956411], [-122.8528655269315, 45.53181973472255], [-122.8528630927755, 45.53165433416294]]]}}]}'::jsonb, NULL),
  ('EF~33855', 'The Fitted Closet of Central Oregon', 'ESQ', '2121 SW Deerhound Ave Ste 102', 'Redmond', 'OR', '97756', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-121.1920272533005, 44.23585645806588], [-121.1917074073935, 44.23586614093847], [-121.1917119122652, 44.23562406865108], [-121.1920182435568, 44.23562084101377], [-121.1920272533005, 44.23585645806588]]]}}]}'::jsonb, NULL),
  ('EF~31817', 'Hollis TV & Appliance', 'ESQ', '2102 E Camelback Rd', 'Scottsdale', 'AZ', '85016', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.036554175978, 33.50981985419065], [-112.036554175978, 33.50949414084261], [-112.0362688766323, 33.50949414084261], [-112.0362688766323, 33.50981985419065], [-112.036554175978, 33.50981985419065]]]}}]}'::jsonb, NULL),
  ('EF~01719', 'Hollis TV and Appliance', 'ESQ', '7346 W Bell Rd', 'Glendale', 'AZ', '85308', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.2170658409595, 33.63955036720215], [-112.217064499855, 33.64011420889831], [-112.2173803299665, 33.64011476715552], [-112.217376306653, 33.63954785502789], [-112.2170658409595, 33.63955036720215]]]}}]}'::jsonb, NULL),
  ('EF~01284', 'Ironbark Freight', 'ESQ', '4961 W Bell Rd Ste B3', 'Glendale', 'AZ', '85308', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.16771453619, 33.63795372613185], [-112.1678506582975, 33.63794981823278], [-112.167846634984, 33.63797326562458], [-112.1680585294962, 33.63797382389574], [-112.1680571883917, 33.63794256070545], [-112.1681564301252, 33.63794535206218], [-112.168155759573, 33.63757800873801], [-112.167711853981, 33.63757968355917], [-112.16771453619, 33.63795372613185]]]}}]}'::jsonb, NULL),
  ('EF~01411', 'Loft & Lane Furniture', 'ESQ', '6767 W Bell Rd', 'Glendale', 'AZ', '85308', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.2046780586243, 33.63625209844604], [-112.2046887874603, 33.63568041545752], [-112.2051286697388, 33.63565808401377], [-112.2051340341568, 33.63554642670812], [-112.2050535678863, 33.63554196041288], [-112.2050321102142, 33.63546603335843], [-112.2034227848053, 33.63547496595655], [-112.2034227848053, 33.63576527489098], [-112.203186750412, 33.63577420745804], [-112.2032135725021, 33.63627442973578], [-112.2046780586243, 33.63625209844604]]]}}]}'::jsonb, NULL),
  ('EF~01541', 'Mattress Harbor', 'ESQ', '8230 W Bell Rd', 'Glendale', 'AZ', '85308', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-112.232361137867, 33.64045921120451], [-112.2322565317154, 33.64017338414937], [-112.2320728003979, 33.64021246212306], [-112.232184112072, 33.6405005220676], [-112.232361137867, 33.64045921120451]]]}}]}'::jsonb, NULL),
  ('EF~17672', 'Tumbleweed Rent-to-Own', 'ESQ', '1509A Lititz Pike', 'Lancaster', 'PA', '17601', '{"type": "FeatureCollection", "features": [{"id": "d240d24da34aef9786b8b15f937c9102", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.30615040034078, 40.06490672657275], [-76.30608167946333, 40.06450871001537], [-76.30587949723028, 40.06453107470895], [-76.30595191687368, 40.06492725393732], [-76.30615040034078, 40.06490672657275]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~17700', 'Tumbleweed Rent-to-Own', 'ESQ', '3137 Cape Horn Rd', 'Red Lion', 'PA', '17356', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.6288997232914, 39.91984043333827], [-76.62865296006203, 39.91990934620002], [-76.62873476743698, 39.92006465702223], [-76.62898153066635, 39.91999677286511], [-76.6288997232914, 39.91984043333827]]]}}]}'::jsonb, NULL),
  ('EF~17703', 'Tumbleweed Rent-to-Own', 'ESQ', '3243 Paxton St Ste B', 'Harrisburg', 'PA', '17111', '{"type": "FeatureCollection", "features": [{"id": "211d9e6156a6babe637793675d64d46d", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.83494701981465, 40.25467794243504], [-76.83502804681075, 40.25449174300844], [-76.83468191116586, 40.25439885353743], [-76.83459630013297, 40.25458607672088], [-76.83494701981465, 40.25467794243504]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~17708', 'Tumbleweed Rent-to-Own', 'ESQ', '400 Loucks Rd', 'York', 'PA', '17404', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.74033209681511, 39.98287697427013], [-76.74043804407118, 39.98288262608769], [-76.7406003177166, 39.98281120763147], [-76.7404118925333, 39.98255841652475], [-76.74017585813999, 39.98266580147905], [-76.74033209681511, 39.98287697427013]]]}}]}'::jsonb, NULL),
  ('EF~34555', 'Beacon Electronics', 'ESQ', '5000 Jonestown Rd', 'Harrisburg', 'PA', '17112', '{"type": "FeatureCollection", "features": [{"id": "9544c801a4c530e5f35cf57d883112bd", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.80578242774115, 40.30823453746888], [-76.80602679894135, 40.30799084666222], [-76.80591871167908, 40.30794067491615], [-76.80597040558742, 40.30773998756027], [-76.80508221026317, 40.30762530880313], [-76.8049835218941, 40.30811985955143], [-76.80578242774115, 40.30823453746888]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~34560', 'Alder HomeStore', 'ESQ', '3880 Union Deposit Rd', 'Harrisburg', 'PA', '17109', '{"type": "FeatureCollection", "features": [{"id": "f2d0b5f504837d5a7814377f6fbc3914", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.82479381693452, 40.27999694029452], [-76.82474446547921, 40.27969103389148], [-76.82479381693452, 40.27968632762816], [-76.82475680334292, 40.27942277636836], [-76.82470128295556, 40.27942277636836], [-76.8246827761598, 40.27914039887872], [-76.8237882810313, 40.27920158076785], [-76.8237882810313, 40.27929570664401], [-76.82387464607815, 40.2792862940621], [-76.82399185578451, 40.280067533883], [-76.82479381693452, 40.27999694029452]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~32344', 'Pinnacle Rental Purchase', 'ESQ', '3350 Paxton St', 'Harrisburg', 'PA', '17111', '{"type": "FeatureCollection", "features": [{"id": "IGUgumNliVsvlAKBouZGlzWJfPQ6r8Ll", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.8313579538715, 40.25501529815668], [-76.8311334680265, 40.25495594365515], [-76.83142944682389, 40.25430936729028], [-76.83165889331745, 40.25437717812792], [-76.8313579538715, 40.25501529815668]]]}, "properties": {}}, {"id": "nnY25hnL2mwc23K4gAa1DwnLQ2gzAxWa", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.8316862294061, 40.25433130341605], [-76.83144473096507, 40.25426850225952], [-76.83148050851224, 40.25420570104555], [-76.83172200695279, 40.25426713701614], [-76.8316862294061, 40.25433130341605]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~34566', 'Rent-A-Hub', 'ESQ', '200 S Spring Garden St #7', 'Carlisle ', 'PA', '17013', '{"type": "FeatureCollection", "features": [{"id": "4659f1898b21b308289b0b96cbc88aff", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-77.18211389718653, 40.19838618023695], [-77.18214100129782, 40.19828726819631], [-77.18183080980432, 40.19822976112891], [-77.18180671726142, 40.19833327381463], [-77.18211389718653, 40.19838618023695]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~17134', 'Mattress Harbor', 'ESQ', '10410 S Memorial Dr, Ste B', 'Tulsa', 'OK', '74133', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-95.88705584406853, 36.01335881403177], [-95.88724091649055, 36.0133653227866], [-95.88723823428154, 36.01325358908744], [-95.88705852627754, 36.01325141949949], [-95.88705584406853, 36.01335881403177]]]}}]}'::jsonb, NULL),
  ('EF~17144', 'Mattress Harbor', 'ESQ', '19361 Robson Rd Ste C', 'Catoosa', 'OK', '74015', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-95.76027385890482, 36.16591109415452], [-95.76027251780033, 36.16605833974329], [-95.76055884361267, 36.16606104646107], [-95.76055817306042, 36.16590947012076], [-95.76027385890482, 36.16591109415452]]]}}]}'::jsonb, NULL),
  ('EF~17152', 'Mattress Harbor', 'ESQ', '9045 N 121st East Ave Ste 1400', 'Owasso', 'OK', '74055', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-95.84053628146648, 36.290305738833], [-95.84031634032726, 36.29037978513125], [-95.8403854072094, 36.29051760834598], [-95.84053292870522, 36.29047436971658], [-95.84053829312325, 36.2904813959955], [-95.84061942994595, 36.29045761474126], [-95.84058925509453, 36.29039113528754], [-95.84057986736298, 36.29039221625472], [-95.84053628146648, 36.290305738833]]]}}]}'::jsonb, NULL),
  ('EF~17162', 'Mattress Harbor', 'ESQ', '101 N Wilson Ave', 'Sand Springs', 'OK', '74063', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-96.11492425203323, 36.13787688455985], [-96.11492425203323, 36.1374913084592], [-96.11476600170134, 36.13748914229597], [-96.11477136611938, 36.13787688455985], [-96.11492425203323, 36.13787688455985]]]}}]}'::jsonb, NULL),
  ('zzy-223@5r6-t7x-hnq', 'Mattress Harbor', 'Placegrid', '1552 S Lynn Lane Rd', 'Broken Arrow', 'OK', '74012', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-95.780113, 36.066997], [-95.780427, 36.066994], [-95.780425, 36.067059], [-95.780113, 36.067061], [-95.780113, 36.066997]]]}, "properties": {"placekey": "zzy-223@5r6-t7x-hnq", "wkt_area_sq_meters": 201}}]}'::jsonb, NULL),
  ('222-222@5r6-t8m-73q', 'Crestline Furniture', 'Placegrid', '11214 E 71st St', 'Tulsa', 'OK', '74133', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-95.851498, 36.059541], [-95.851496, 36.059143], [-95.851493, 36.059139], [-95.851496, 36.05902], [-95.851864, 36.059026], [-95.851866, 36.05896], [-95.852056, 36.058963], [-95.852055, 36.05901], [-95.852381, 36.059016], [-95.852368, 36.059541], [-95.852131, 36.059537], [-95.852129, 36.059594], [-95.851565, 36.059585], [-95.851566, 36.059543], [-95.851498, 36.059541]]]}, "properties": {"placekey": "222-222@5r6-t8m-73q", "wkt_area_sq_meters": 4968}}]}'::jsonb, NULL),
  ('22j-223@5r6-v2s-vzz', 'Mattress by Invitation', 'Placegrid', '2212 E Shawnee Byp', 'Muskogee', 'OK', '74403', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-95.34744, 35.772074], [-95.347444, 35.771856], [-95.34761, 35.771858], [-95.347605, 35.772076], [-95.34744, 35.772074]]]}, "properties": {"placekey": "22j-223@5r6-v2s-vzz", "wkt_area_sq_meters": 362}}]}'::jsonb, NULL),
  ('zzw-222@5r8-fpz-sdv', 'Mattress Realm Tulsa', 'Placegrid', '2909 S Sheridan Rd', 'Tulsa', 'OK', '74129', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-95.904258, 36.121208], [-95.904117, 36.12121], [-95.904112, 36.120959], [-95.904259, 36.120959], [-95.904258, 36.121208]]]}, "properties": {"placekey": "zzw-222@5r8-fpz-sdv", "wkt_area_sq_meters": 360}}]}'::jsonb, NULL),
  ('EF~17177', 'Mattress Maelstrom', 'ESQ', '532 Plaza Ct', 'Sand Springs', 'OK', '74063', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-96.10254853963852, 36.13921230624027], [-96.10227093100548, 36.13943866500216], [-96.10233396291733, 36.13949173466522], [-96.10261425375938, 36.13927079134181], [-96.10254853963852, 36.13921230624027]]]}}]}'::jsonb, NULL),
  ('EF~36081', 'Crown Rental Co.', 'ESQ', '4916 East Busch Boulevard', 'Tampa', 'FL', '33617', '{"type": "FeatureCollection", "features": [{"id": "kTAX60dwa2KvSZShvXNTqYwcuED4zufi", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-82.40444387515265, 28.03362862159524], [-82.40447766709248, 28.0331161349239], [-82.40417046763892, 28.03312426965182], [-82.40417968362274, 28.03363133315816], [-82.40444387515265, 28.03362862159524]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~36082', 'Crown Rental Co.', 'ESQ', '2610 US Route 92', 'Lakeland', 'FL', '33801', '{"type": "FeatureCollection", "features": [{"id": "WU1fb6McJ477fj3q9VEpveacMlbchvHf", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-81.90769126243816, 28.04952106738236], [-81.90771195205201, 28.04913480924171], [-81.90763078510473, 28.04914042755203], [-81.90761487001663, 28.04951966280868], [-81.90769126243816, 28.04952106738236]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~36084', 'Crown Rental Co.', 'ESQ', '38925 County Road 54', 'Zephyrhills', 'FL', '33542', '{"type": "FeatureCollection", "features": [{"id": "mMKSnGhtJTTQue6sLUEpjUJYMV02usTs", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-82.17235253714516, 28.2531845910942], [-82.17247459905009, 28.25314763109176], [-82.17253753721936, 28.25332907098299], [-82.17241356809788, 28.25336099093164], [-82.17235253714516, 28.2531845910942]]]}, "properties": {}}]}'::jsonb, NULL),
  ('222-22k@8dj-f7w-d35', 'Meadowbrook Garden Center', 'Placegrid', '2701 E Fletcher Ave', 'Tampa', 'FL', '33612', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-82.427738, 28.068804], [-82.427736, 28.068357], [-82.42771, 28.068358], [-82.427709, 28.068334], [-82.427678, 28.068334], [-82.427677, 28.068224], [-82.4276, 28.068225], [-82.4276, 28.067898], [-82.427692, 28.067898], [-82.427689, 28.067633], [-82.428727, 28.067628], [-82.428728, 28.067748], [-82.428771, 28.067749], [-82.428772, 28.067864], [-82.428798, 28.067864], [-82.4288, 28.068291], [-82.428644, 28.068291], [-82.428647, 28.068801], [-82.427739, 28.068806], [-82.427738, 28.068804]]]}, "properties": {"placekey": "222-22k@8dj-f7w-d35", "wkt_area_sq_meters": 13285}}]}'::jsonb, NULL),
  ('EF~04423', 'Tumbleweed Rent-to-Own', 'ESQ', '927 E Memorial Blvd', 'Lakeland', 'FL', '33801', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-81.94695308804512, 28.05375069274105], [-81.94740772247314, 28.05375069274105], [-81.94741040468216, 28.05360038384066], [-81.94694504141808, 28.05359683323416], [-81.94695308804512, 28.05375069274105]]]}}]}'::jsonb, NULL),
  ('EF~36088', 'Harbor City Home Furniture', 'ESQ', '3205 South Frontage Road', 'Plant City', 'FL', '33566', '{"type": "FeatureCollection", "features": [{"id": "hjL4ShcHSs1aEu7RUKr0tanl5VZfTgl8", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-82.08850428311088, 28.03606260427716], [-82.08842918125814, 28.03387505181202], [-82.08313986508085, 28.03387505181202], [-82.0825497834291, 28.03504933060637], [-82.08195969744575, 28.0355322952896], [-82.08194896860945, 28.036005787973], [-82.08850428311088, 28.03606260427716]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EG~00730', 'Meadowbrook Supercenter', 'ESQ', '2120 US Route 92', 'Auburndale', 'FL', '33823', '{"type": "FeatureCollection", "features": [{"id": "8tU4ghdHZPdMtHn5HM1TY6MdCQYXfV5q", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-81.81681963835902, 28.06054296934074], [-81.8168410959125, 28.05953939695591], [-81.81530688086873, 28.05951099382729], [-81.81524250820905, 28.06054296934074], [-81.81681963835902, 28.06054296934074]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EZ~00934', 'Northgate Fulfillment Warehouse', 'ESQ', '8100 Commonwealth Avenue', 'Lakeland', 'FL', '33809', '{"type": "FeatureCollection", "features": [{"id": "idYHDjZKcxrTHJ7LmtAcXuRjsHGiuKf0", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-81.88891783222242, 28.15160968317417], [-81.8888856457142, 28.14998261294032], [-81.8849374340446, 28.14994477380395], [-81.88492670520827, 28.15162860244986], [-81.88891783222242, 28.15160968317417]]]}, "properties": {}}]}'::jsonb, NULL),
  ('EF~22278', 'Ironbark Freight', 'ESQ', '6359 E Virginia Beach Blvd', 'Norfolk', 'VA', '23502', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.18635669350623, 36.85448415220694], [-76.18640094995499, 36.85360313200139], [-76.18607640266418, 36.85360205888895], [-76.1860254406929, 36.85453995338835], [-76.18635937571526, 36.85454746508275], [-76.18635669350623, 36.85448415220694]]]}}]}'::jsonb, NULL),
  ('222-222@64h-vmb-n89', 'Boxcar Mattress & Furniture Direct', 'Placegrid', '5600 Virginia Beach Blvd', 'Virginia Beach', 'VA', '23462', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.174913, 36.854724], [-76.175123, 36.854395], [-76.175298, 36.854464], [-76.175088, 36.854793], [-76.174913, 36.854724]]]}, "properties": {"placekey": "222-222@64h-vmb-n89", "wkt_area_sq_meters": 712}}]}'::jsonb, NULL),
  ('223-223@64h-vmf-9mk', 'The Clearance Barn', 'Placegrid', '801 N Military Hwy', 'Norfolk', 'VA', '23502', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.212287, 36.852083], [-76.211412, 36.852073], [-76.21145, 36.850672], [-76.21207, 36.850687], [-76.212062, 36.851005], [-76.212322, 36.851003], [-76.212287, 36.852083]]]}, "properties": {"placekey": "223-223@64h-vmf-9mk", "wkt_area_sq_meters": 11319}}]}'::jsonb, NULL),
  ('226-226@64h-vm9-t9z', 'Price Breakers Furniture Mattress & More', 'Placegrid', '368 Newtown Rd', 'Virginia Beach', 'VA', '23462', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.17858992230082, 36.85075444270439], [-76.17839094722395, 36.85065893466749], [-76.17843697799998, 36.85056483900007], [-76.17848395898106, 36.85057912527765], [-76.1786424559708, 36.85064705255883], [-76.17858992230082, 36.85075444270439]]]}}]}'::jsonb, 'Frame is not shapped correctly '),
  ('zzy-222@64h-vmb-vpv', 'Mattress Harbor', 'Placegrid', '5325 Virginia Beach Blvd', 'Virginia Beach', 'VA', '23462', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-76.165012, 36.848245], [-76.16502, 36.848221], [-76.165169, 36.848259], [-76.165137, 36.848339], [-76.16499, 36.8483], [-76.164871, 36.848595], [-76.164624, 36.848534], [-76.16476, 36.848183], [-76.165012, 36.848245]]]}, "properties": {"placekey": "zzy-222@64h-vmb-vpv", "wkt_area_sq_meters": 1075}}]}'::jsonb, NULL),
  ('EF~00116', 'Summit Ridge Furniture Warehouse', 'ESQ', '10550 Jake Jabs Blvd', 'Longmont', 'CO', '80504', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-104.9753415584564, 40.15708987100651], [-104.9766558408737, 40.1564543814888], [-104.9766987562179, 40.1547241798898], [-104.9762213230133, 40.1544945763645], [-104.9757868051529, 40.1544330752884], [-104.9752932786942, 40.15430597288796], [-104.9740380048752, 40.15449867643423], [-104.9739897251129, 40.15710217074496], [-104.9753415584564, 40.15708987100651]]]}}]}'::jsonb, NULL),
  ('EF~00497', 'Summit Ridge Furniture Warehouse', 'ESQ', '2805 N Chestnut St', 'Colorado Springs', 'CO', '80907', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-104.8347347974777, 38.87147280066387], [-104.8347187042236, 38.87219950765181], [-104.8347991704941, 38.87217444891384], [-104.8348635435104, 38.87222038992672], [-104.834960103035, 38.87261715198402], [-104.8350620269775, 38.87279256187175], [-104.8356252908707, 38.87280926755275], [-104.8356413841248, 38.87221621347222], [-104.8356467485428, 38.87148115365995], [-104.8347347974777, 38.87147280066387]]]}}]}'::jsonb, NULL),
  ('EF~00503', 'Summit Ridge Furniture Warehouse', 'ESQ', '625 SW Frontage Rd', 'Fort Collins', 'CO', '80524', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-105.0046983361244, 40.5796659186309], [-105.0047224760056, 40.57902828961601], [-105.0033116340637, 40.5790303267791], [-105.0033062696457, 40.57918718814994], [-105.0028342008591, 40.57921774551706], [-105.0028368830681, 40.57962517574462], [-105.0031560659409, 40.57980851853745], [-105.0035020709038, 40.57955387563394], [-105.003722012043, 40.57965980719953], [-105.0046983361244, 40.5796659186309]]]}}]}'::jsonb, NULL),
  ('EF~03632', 'Tumbleweed Rent-to-Own', 'ESQ', '1612 W US Highway 50', 'Pueblo', 'CO', '81008', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-104.628743827343, 38.30849705598725], [-104.6283964812756, 38.30844233408641], [-104.6283589303493, 38.30861491840265], [-104.6281631290913, 38.30860965669175], [-104.6281255781651, 38.30873172828606], [-104.6283012628555, 38.30878013593036], [-104.6286700665951, 38.30884432862622], [-104.628743827343, 38.30849705598725]]]}}]}'::jsonb, NULL),
  ('EF~03653', 'Appliance Works & Mattress Kingdom', 'ESQ', '1096 S Sable Blvd', 'Aurora', 'CO', '80012', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-104.8189888894558, 39.69718117048287], [-104.8189875483513, 39.69692113437942], [-104.8187126219273, 39.6969170068143], [-104.8186428844929, 39.69693042139995], [-104.8186442255974, 39.6971326717601], [-104.8187099397182, 39.69717910670811], [-104.8189888894558, 39.69718117048287]]]}}]}'::jsonb, NULL),
  ('EF~03762', 'Cushion Lane Recliners', 'ESQ', '10038 Wadsworth Pkwy', 'Broomfield', 'CO', '80021', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-105.0951209664345, 39.87896700971433], [-105.0951290130615, 39.87863767632594], [-105.0950860977173, 39.87852652595038], [-105.0944772362709, 39.87850800087027], [-105.0940883159637, 39.87866649306056], [-105.0940749049187, 39.87887644319019], [-105.0943511724472, 39.87897524302878], [-105.0951209664345, 39.87896700971433]]]}}]}'::jsonb, NULL),
  ('EF~03801', 'Mattress Harbor', 'ESQ', '2107 S College Ave', 'Fort Collins', 'CO', '80525', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-105.0776805728674, 40.56007693344106], [-105.0776805728674, 40.55991238572536], [-105.0774592906237, 40.55987672517638], [-105.0772970169783, 40.55987672517638], [-105.0772929936647, 40.56009883914361], [-105.0776805728674, 40.56007693344106]]]}}]}'::jsonb, NULL),
  ('01~00027', 'Beacon Electronics', 'ESQ', '384 S Wadsworth Blvd', 'Lakewood', 'CO', '80226', '{"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-105.0812110304832, 39.70974944580479], [-105.0812127068639, 39.70953510991563], [-105.0811010599136, 39.70953485198998], [-105.0810997188091, 39.70974944580479], [-105.0812110304832, 39.70974944580479]]]}}]}'::jsonb, NULL),
  ('226-224@62k-f24-cqz', 'Alderbrook Hardware', 'Placegrid', '26 High St', 'Clinton', 'MA', '01510', '{"type": "FeatureCollection", "features": [{"id": "3JHhwIOeIFxecZoYqpLeV84jMCTRgZj8", "type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-71.68548344437805, 42.41676108628617], [-71.68551444437804, 42.41653408628617], [-71.68499743420085, 42.41649516080951], [-71.68496644437805, 42.41672208628617], [-71.68548344437805, 42.41676108628617]]]}, "properties": {"placekey": "226-224@62k-f24-cqz", "wkt_area_sq_meters": 1083}}]}'::jsonb, 'Has a tiny polygon hidden somewhere causing an error.')
  ) AS v(external_id, title, source, street, city, state, zip_code, polygon, issue_detail);

-- Which market holds which place, and which places are the competitors it watches.
-- A market is an advertiser's own places, and the competitors it watches beside them.
INSERT INTO places.markets (title, advertiser_id, status)
SELECT m.title, a.id, m.status FROM (VALUES
    ('Quillon Home Furnishings - Phoenix', 'Quillon Home Furnishings', true),
    ('Quillon Home Furnishings - Portland', 'Quillon Home Furnishings', true),
    ('CCW OR019: Portland', 'Cascadia Closet Works', true),
    ('Hollis TV & Appliance - 2102 E Camelback Rd', 'Hollis TV & Appliance', true),
    ('Hollis TV & Appliance - 7346 W Bell Rd', 'Hollis TV & Appliance', true),
    ('Tumbleweed Rent-to-Own', 'Tumbleweed Rent-to-Own', true),
    ('SRFW - CO', 'Summit Ridge Furniture Warehouse', true),
    ('Red Mesa Mattress Ventures', 'Red Mesa Mattress Ventures', true),
    ('Crown Rental Co.', 'Crown Rental Co.', true),
    ('Ironbark Freight Furniture and Mattress - Virginia', 'Ironbark Freight Furniture and Mattress', true)
  ) AS m(title, advertiser, status)
  JOIN campaigns.advertisers a ON a.title = m.advertiser;

-- Which market holds which place, and which places are the competitors it watches.
INSERT INTO places.market_owned (market_id, geoframe_id)
SELECT m.id, g.id FROM (VALUES ('Quillon Home Furnishings - Phoenix', 'EF~34273'), ('Quillon Home Furnishings - Phoenix', 'EF~34312'), ('Quillon Home Furnishings - Phoenix', 'EF~34319'), ('Quillon Home Furnishings - Phoenix', 'EF~34320'), ('Quillon Home Furnishings - Portland', 'EF~34290'), ('Quillon Home Furnishings - Portland', 'EF~34291'), ('Quillon Home Furnishings - Portland', 'EF~34292'), ('Quillon Home Furnishings - Portland', 'EF~34293'), ('CCW OR019: Portland', 'EF~32033'), ('CCW OR019: Portland', 'EF~32034'), ('CCW OR019: Portland', 'EF~32858'), ('Hollis TV & Appliance - 2102 E Camelback Rd', 'EF~31817'), ('Hollis TV & Appliance - 7346 W Bell Rd', 'EF~01719'), ('Tumbleweed Rent-to-Own', 'EF~17672'), ('Tumbleweed Rent-to-Own', 'EF~17700'), ('Tumbleweed Rent-to-Own', 'EF~17703'), ('Tumbleweed Rent-to-Own', 'EF~17708'), ('Red Mesa Mattress Ventures', 'EF~17134'), ('Red Mesa Mattress Ventures', 'EF~17144'), ('Red Mesa Mattress Ventures', 'EF~17152'), ('Red Mesa Mattress Ventures', 'EF~17162'), ('Red Mesa Mattress Ventures', 'zzy-223@5r6-t7x-hnq'), ('Crown Rental Co.', 'EF~36081'), ('Crown Rental Co.', 'EF~36082'), ('Crown Rental Co.', 'EF~36084'), ('Crown Rental Co.', '222-22k@8dj-f7w-d35'), ('Ironbark Freight Furniture and Mattress - Virginia', 'EF~22278'), ('SRFW - CO', 'EF~00116'), ('SRFW - CO', 'EF~00497'), ('SRFW - CO', 'EF~00503')) AS v(market, external_id)
  JOIN places.markets m ON m.title = v.market
  JOIN places.geoframes g ON g.external_id = v.external_id;

INSERT INTO places.market_competitors (market_id, geoframe_id)
SELECT m.id, g.id FROM (VALUES ('Quillon Home Furnishings - Phoenix', 'EF~00499'), ('Quillon Home Furnishings - Phoenix', 'EF~01298'), ('Quillon Home Furnishings - Phoenix', 'EF~01410'), ('Quillon Home Furnishings - Phoenix', 'EF~33479'), ('Quillon Home Furnishings - Portland', 'EF~17297'), ('Quillon Home Furnishings - Portland', 'EF~26577'), ('Quillon Home Furnishings - Portland', 'EF~28986'), ('Quillon Home Furnishings - Portland', 'EF~34331'), ('CCW OR019: Portland', 'EF~31755'), ('CCW OR019: Portland', 'EF~31757'), ('CCW OR019: Portland', 'EF~33855'), ('Hollis TV & Appliance - 7346 W Bell Rd', 'EF~01284'), ('Hollis TV & Appliance - 7346 W Bell Rd', 'EF~01411'), ('Hollis TV & Appliance - 7346 W Bell Rd', 'EF~01541'), ('Hollis TV & Appliance - 7346 W Bell Rd', 'EF~34312'), ('Tumbleweed Rent-to-Own', 'EF~34555'), ('Tumbleweed Rent-to-Own', 'EF~34560'), ('Tumbleweed Rent-to-Own', 'EF~32344'), ('Tumbleweed Rent-to-Own', 'EF~34566'), ('Red Mesa Mattress Ventures', '222-222@5r6-t8m-73q'), ('Red Mesa Mattress Ventures', '22j-223@5r6-v2s-vzz'), ('Red Mesa Mattress Ventures', 'zzw-222@5r8-fpz-sdv'), ('Red Mesa Mattress Ventures', 'EF~17177'), ('Crown Rental Co.', 'EF~04423'), ('Crown Rental Co.', 'EF~36088'), ('Crown Rental Co.', 'EG~00730'), ('Crown Rental Co.', 'EZ~00934'), ('Ironbark Freight Furniture and Mattress - Virginia', '222-222@64h-vmb-n89'), ('Ironbark Freight Furniture and Mattress - Virginia', '223-223@64h-vmf-9mk'), ('Ironbark Freight Furniture and Mattress - Virginia', '226-226@64h-vm9-t9z'), ('Ironbark Freight Furniture and Mattress - Virginia', 'zzy-222@64h-vmb-vpv'), ('SRFW - CO', 'EF~03632'), ('SRFW - CO', 'EF~03653'), ('SRFW - CO', 'EF~03762'), ('SRFW - CO', 'EF~03801')) AS v(market, external_id)
  JOIN places.markets m ON m.title = v.market
  JOIN places.geoframes g ON g.external_id = v.external_id;

-- Address lists and matchbacks: measuring what a campaign sold. The addresses are the real
-- ones of the places above.
INSERT INTO measurement.address_lists (title, tenant_id, addresses)
SELECT l.title, t.id, l.addresses FROM (VALUES
    ('Northwind do-not-mail', 'tenant_northwind', ARRAY['10165 W McDowell Road, Avondale, AZ 85392',
      '5735 W Bell Rd, Glendale, AZ 85308', '10487 Southwest Cascade Avenue, Tigard, OR 97223']),
    ('Contoso employees', 'tenant_contoso', ARRAY['10410 S Memorial Dr, Ste B, Tulsa, OK 74133',
      '4916 East Busch Boulevard, Tampa, FL 33617'])
  ) AS l(title, role, addresses) JOIN campaigns.tenants t ON t.role = l.role;

INSERT INTO measurement.matchbacks (name, household_totals, breakdowns) VALUES
  ('Quillon Furnishings spring sales lift', true, '[["region"], ["channel", "store"]]'),
  ('Tulsa mattress launch lift', false, '[["model"]]'),
  ('Virginia Beach freight test', true, '[["region", "store"], ["device"]]');
INSERT INTO measurement.matchback_objectives (matchback_id, objective_id)
SELECT mb.id, o.id FROM measurement.matchbacks mb JOIN campaigns.objectives o ON
  (mb.name, o.name) IN (('Quillon Furnishings spring sales lift', 'Quillon Furnishings Portland trail'),
                        ('Quillon Furnishings spring sales lift', 'Quillon Furnishings Phoenix spring'),
                        ('Tulsa mattress launch lift', 'Tulsa mattress launch'),
                        ('Virginia Beach freight test', 'Virginia Beach freight test'));
INSERT INTO measurement.matchback_blacklists (matchback_id, address_list_id)
SELECT mb.id, l.id FROM measurement.matchbacks mb JOIN measurement.address_lists l ON
  (mb.name, l.title) IN (('Quillon Furnishings spring sales lift', 'Northwind do-not-mail'),
                         ('Tulsa mattress launch lift', 'Contoso employees'));
INSERT INTO measurement.matchback_omitted_audiences (matchback_id, audience_id)
SELECT mb.id, au.id FROM measurement.matchbacks mb JOIN audiences.audiences au ON
  (mb.name, au.name) IN (('Quillon Furnishings spring sales lift', 'Phoenix new movers'),
                         ('Virginia Beach freight test', 'Colorado clearance shoppers'));
