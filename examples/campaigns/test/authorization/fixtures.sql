CREATE ROLE unassigned LOGIN;
GRANT platform_users, campaigns_planners TO unassigned;
INSERT INTO campaigns.advertisers (title,tenant_id)
SELECT 'Regression ' || title,id FROM campaigns.tenants;
INSERT INTO campaigns.objective_tenants (objective_id,tenant_id)
SELECT DISTINCT ON (a.tenant_id) o.id,a.tenant_id FROM campaigns.objectives o
JOIN campaigns.advertisers a ON a.id=o.advertiser_id ORDER BY a.tenant_id,o.name;
INSERT INTO campaigns_measurement.address_lists (title,tenant_id)
SELECT 'Regression West',id FROM campaigns.tenants WHERE title='Northwind West';
INSERT INTO campaigns_measurement.matchbacks (name) VALUES ('Regression West');
INSERT INTO campaigns_measurement.matchback_objectives (matchback_id,objective_id)
SELECT m.id,o.id FROM campaigns_measurement.matchbacks m,campaigns.objectives o
WHERE m.name='Regression West' AND o.name='Spencer holiday appliance run';
INSERT INTO campaigns_measurement.matchback_blacklists (matchback_id,address_list_id)
SELECT m.id,l.id FROM campaigns_measurement.matchbacks m,campaigns_measurement.address_lists l
WHERE m.name=l.title AND m.name='Regression West';
INSERT INTO campaigns_measurement.matchback_omitted_audiences (matchback_id,audience_id)
SELECT m.id,a.id FROM campaigns_measurement.matchbacks m,campaigns_audiences.audiences a
WHERE (m.name,a.name) IN (('Regression West','Bell Road appliance shoppers'),('Tulsa mattress launch lift','Tulsa mattress shoppers'));
-- Spare parents also provide vacant pairs for insert controls.
INSERT INTO campaigns.contracts(label) SELECT 'Regression '||title FROM campaigns.tenants;
INSERT INTO campaigns.contract_tenants(contract_id,tenant_id)
SELECT c.id,t.id FROM campaigns.contracts c JOIN campaigns.tenants t ON c.label='Regression '||t.title;
INSERT INTO campaigns.objectives(name,contract_id)
SELECT c.label,c.id FROM campaigns.contracts c WHERE c.label LIKE 'Regression %';
INSERT INTO campaigns_audiences.audiences(name,advertiser_id)
SELECT title,id FROM campaigns.advertisers WHERE title LIKE 'Regression %';
INSERT INTO campaigns_places.markets(title,advertiser_id)
SELECT title,id FROM campaigns.advertisers WHERE title LIKE 'Regression %';
INSERT INTO campaigns_measurement.matchbacks(name)
SELECT title FROM campaigns.advertisers WHERE title LIKE 'Regression %';
INSERT INTO campaigns_measurement.matchback_objectives(matchback_id,objective_id)
SELECT m.id,o.id FROM campaigns_measurement.matchbacks m JOIN campaigns.objectives o ON o.name=m.name
WHERE m.name LIKE 'Regression %';
-- Admin can revoke and restore the grant it issued while the test login stays connected.
REVOKE tenant_northwind FROM "alice@example.com";
SET ROLE campaigns_admins;
GRANT tenant_northwind TO "alice@example.com";
RESET ROLE;
INSERT INTO campaigns.contracts(label) VALUES ('Deletable Contoso contract');
INSERT INTO campaigns.contract_tenants(contract_id,tenant_id)
SELECT c.id,t.id FROM campaigns.contracts c,campaigns.tenants t
WHERE c.label='Deletable Contoso contract' AND t.title='Contoso';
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
