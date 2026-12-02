CREATE ROLE unassigned LOGIN;
CREATE ROLE tenant_regression NOLOGIN;
CREATE ROLE tenant_regression_delete NOLOGIN;
GRANT platform_users, campaigns_planners TO unassigned;
-- Give the operator grant authority for the membership-change fixture.
REVOKE tenant_northwind FROM "alice@example.com";
SET ROLE campaigns_admins;
GRANT tenant_northwind TO "alice@example.com";
RESET ROLE;

-- Keep the declared demo installation intact. Only these added business rows
-- are selected for the paired write controls. "Regression" parents have spare
-- links for INSERT. "Fixture" parents have children for SELECT/UPDATE/DELETE.
SET SESSION AUTHORIZATION "admin@example.com";
INSERT INTO campaigns.advertisers(title,tenant_id)
SELECT prefix || t.title,t.id FROM campaigns.tenants t CROSS JOIN (VALUES ('Fixture '), ('Regression ')) p(prefix);
INSERT INTO campaigns.contracts(label) SELECT title FROM campaigns.advertisers WHERE created_by=session_user;
INSERT INTO campaigns.contract_tenants(contract_id,tenant_id)
SELECT c.id,a.tenant_id FROM campaigns.contracts c JOIN campaigns.advertisers a ON a.title=c.label;
INSERT INTO campaigns.objectives(name,contract_id,advertiser_id)
SELECT c.label,c.id,a.id FROM campaigns.contracts c JOIN campaigns.advertisers a ON a.title=c.label;
INSERT INTO campaigns.contract_contacts(contract_id,person,duty)
SELECT id,'Test planner','designer' FROM campaigns.contracts WHERE label LIKE 'Fixture %';
INSERT INTO campaigns.objective_tenants(objective_id,tenant_id)
SELECT o.id,a.tenant_id FROM campaigns.objectives o JOIN campaigns.advertisers a ON o.advertiser_id=a.id
WHERE o.name LIKE 'Fixture %';
INSERT INTO campaigns_audiences.audiences(name,advertiser_id)
SELECT title,id FROM campaigns.advertisers WHERE created_by=session_user;
INSERT INTO campaigns_audiences.tags(title) VALUES ('Fixture tag');
INSERT INTO campaigns_audiences.audience_tags(audience_id,tag_id)
SELECT a.id,t.id FROM campaigns_audiences.audiences a CROSS JOIN campaigns_audiences.tags t
WHERE a.name LIKE 'Fixture %' AND t.title='Fixture tag';
INSERT INTO campaigns_audiences.objective_audiences(objective_id,audience_id)
SELECT o.id,a.id FROM campaigns.objectives o JOIN campaigns_audiences.audiences a ON a.name=o.name
WHERE o.name LIKE 'Fixture %';

INSERT INTO campaigns_places.markets(title,advertiser_id)
SELECT title,id FROM campaigns.advertisers WHERE created_by=session_user;
INSERT INTO campaigns_places.geoframes(title,external_id,boundary)
VALUES ('Fixture place','ZZ~12345',ST_Multi(ST_MakeEnvelope(1,1,2,2,4326)));
INSERT INTO campaigns_places.market_owned(market_id,geoframe_id)
SELECT m.id,g.id FROM campaigns_places.markets m CROSS JOIN campaigns_places.geoframes g
WHERE m.title LIKE 'Fixture %' AND g.title='Fixture place';
INSERT INTO campaigns_places.market_competitors(market_id,geoframe_id)
SELECT mo.market_id,mo.geoframe_id FROM campaigns_places.market_owned mo WHERE created_by=session_user;

INSERT INTO campaigns_measurement.address_lists(title,tenant_id)
SELECT 'Fixture '||title,id FROM campaigns.tenants;
INSERT INTO campaigns_measurement.matchbacks(name)
SELECT title FROM campaigns.advertisers WHERE created_by=session_user;
INSERT INTO campaigns_measurement.matchback_objectives(matchback_id,objective_id)
SELECT m.id,o.id FROM campaigns_measurement.matchbacks m JOIN campaigns.objectives o ON o.name=m.name
WHERE m.created_by=session_user;
INSERT INTO campaigns_measurement.matchback_blacklists(matchback_id,address_list_id)
SELECT m.id,l.id FROM campaigns_measurement.matchbacks m JOIN campaigns_measurement.address_lists l ON m.name=l.title
WHERE l.created_by=session_user;
INSERT INTO campaigns_measurement.matchback_omitted_audiences(matchback_id,audience_id)
SELECT m.id,a.id FROM campaigns_measurement.matchbacks m JOIN campaigns_audiences.audiences a ON a.name=m.name
WHERE m.name LIKE 'Fixture %';

INSERT INTO campaigns.contracts(label) VALUES ('Deletable Contoso contract');
INSERT INTO campaigns.contract_tenants(contract_id,tenant_id)
SELECT c.id,t.id FROM campaigns.contracts c,campaigns.tenants t
WHERE c.label='Deletable Contoso contract' AND t.title='Contoso';
RESET SESSION AUTHORIZATION;
-- Historical fixtures authored through ordinary granted privileges. The installer
-- supplies the identity here only. Runtime probes authenticate on separate logins.
SET SESSION AUTHORIZATION "alice@example.com";
INSERT INTO campaigns.contracts(label) VALUES ('Revocation control');
INSERT INTO campaigns.contract_tenants(contract_id,tenant_id)
SELECT c.id,t.id FROM campaigns.contracts c,campaigns.tenants t
WHERE c.label='Revocation control' AND t.title='Northwind';
INSERT INTO campaigns_measurement.matchbacks(name) VALUES ('Revocation control');
INSERT INTO campaigns_measurement.matchback_objectives(matchback_id,objective_id)
SELECT m.id,o.id FROM campaigns_measurement.matchbacks m,campaigns.objectives o
WHERE m.name='Revocation control' AND o.name='Regression Northwind';
RESET SESSION AUTHORIZATION;

SET SESSION AUTHORIZATION "admin@example.com";
-- A shared contract can lose one link and still satisfy its deferred constraint.
INSERT INTO campaigns.contracts(label) VALUES ('Shared regression contract');
INSERT INTO campaigns.contract_tenants(contract_id,tenant_id)
SELECT c.id,t.id FROM campaigns.contracts c CROSS JOIN campaigns.tenants t
WHERE c.label='Shared regression contract' AND t.title IN ('Northwind','Contoso');

-- A dedicated objective without a matchback makes deletion independent of random UUID order.
INSERT INTO campaigns.objectives(name,contract_id)
SELECT 'Deletable objective',id FROM campaigns.contracts WHERE label='Regression Contoso';
-- A second Contoso objective permits deleting a measurement link at commit.
INSERT INTO campaigns_measurement.matchback_objectives(matchback_id,objective_id)
SELECT m.id,o.id FROM campaigns_measurement.matchbacks m CROSS JOIN campaigns.objectives o
WHERE m.name='Regression Contoso' AND o.name='Fixture Contoso';
INSERT INTO campaigns.objectives(name,contract_id,cpm,impressions_owed)
SELECT 'Regression West terms',id,25,10000 FROM campaigns.contracts WHERE label='Regression Northwind West';
-- Explicit read access to one objective does not grant its contract.
INSERT INTO campaigns.objective_tenants(objective_id,tenant_id)
SELECT o.id,t.id FROM campaigns.objectives o CROSS JOIN campaigns.tenants t
WHERE o.name='Regression West terms' AND t.title='Contoso';
RESET SESSION AUTHORIZATION;
