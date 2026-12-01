-- The roles of the campaigns example: the groups that own the four schemas, the groups that
-- say what a person may do, the groups that hold the tenants, and the people themselves.
--
-- Run once, as the server's superuser, after migrations/0001_platform.sql and before the
-- schemas:
--   PGOPTIONS='-c deployment.admin=admin@example.com' psql -1 -f apply/roles.sql ...
--
-- The operation is four schemas, and each has an owner group of its own, so that each may
-- be administered on its own:
--
--   campaigns_admins             campaigns, the operation's core: the tenants, the
--                                advertisers, the contracts and the objectives
--   campaigns_audiences_admins   campaigns_audiences: the audiences and what they are
--   campaigns_places_admins      campaigns_places: the places and the markets
--   campaigns_measurement_admins campaigns_measurement: what a campaign sold
--
-- Two more groups say what a person may do, whoever they are: campaigns_planners and
-- campaigns_viewers. And every tenant has a group of its own, whose members are the people
-- who work on it.

DO $$
DECLARE
  admin text := coalesce(nullif(current_setting('deployment.admin', true), ''), 'admin@example.com');
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['campaigns_admins', 'campaigns_audiences_admins', 'campaigns_places_admins',
    'campaigns_measurement_admins', 'campaigns_planners', 'campaigns_viewers',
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
  -- The administrator of the deployment administers the example: each schema's owner group,
  -- with the right to admit others to it.
  FOREACH name IN ARRAY ARRAY['campaigns_admins', 'campaigns_audiences_admins', 'campaigns_places_admins',
    'campaigns_measurement_admins']
  LOOP
    EXECUTE format('GRANT %I TO %I WITH ADMIN OPTION', name, admin);
  END LOOP;
  -- The administrator of the deployment administers roles: an operator of the platform.
  EXECUTE format('GRANT platform_admins TO %I', admin);
END $$;

GRANT platform_users TO campaigns_admins, campaigns_audiences_admins, campaigns_places_admins,
  campaigns_measurement_admins;
GRANT campaigns_planners TO "alice@example.com", "bob@example.com";
GRANT campaigns_viewers TO "carol@example.com";
GRANT tenant_northwind TO "alice@example.com";
GRANT tenant_contoso TO "bob@example.com";
GRANT tenant_northwind_west TO "carol@example.com";
-- A tenant's parent sees what the tenant sees. That is the tenants table's own parent_id,
-- not a grant: one place says who is under whom, and campaigns.reader_tenants() reads it.

-- The administrators may say who is in a tenant: they hold each tenant's group with the
-- right to admit others, so the Roles page can put a person in a tenant and take them out.
-- The deployment's administrator holds campaigns_admins with that right, so it reaches them.
GRANT tenant_northwind, tenant_northwind_west, tenant_contoso TO campaigns_admins WITH ADMIN OPTION;
-- And the same for the groups that say what a person may do: a planner plans, a viewer
-- reads. Who may do what, and whose rows they see, are two questions, and both are
-- answered here, by PostgreSQL.
GRANT campaigns_planners, campaigns_viewers TO campaigns_admins WITH ADMIN OPTION;
