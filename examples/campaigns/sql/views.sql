-- Campaigns: the views of the operation, written as PostgreSQL.
--
-- What used to be virtual fields. A view here reaches across the schemas, which is why it
-- comes after them: the objective's overview counts the audiences it runs against, and
-- those live in campaigns_audiences. Every view is security_invoker, so each asks as the
-- reader: the rows it shows are the rows the reader may see, and the columns are the
-- columns the reader may read.
--
-- Run once, as the server's superuser, after the schemas and before the demonstration rows.

-- Each objective with its terms and the version they are at, and the audiences it runs
-- against: one view over the core and over the audiences.
CREATE VIEW campaigns.objective_overview WITH (security_invoker) AS
  SELECT o.id, o.name, c.label AS contract, a.title AS advertiser, o.starts_at,
         o.impressions_owed, o.budget, o.version AS terms_version,
         (SELECT count(*) FROM campaigns_audiences.objective_audiences x WHERE x.objective_id = o.id) AS audiences
    FROM campaigns.objectives o
    JOIN campaigns.contracts c ON c.id = o.contract_id
    LEFT JOIN campaigns.advertisers a ON a.id = o.advertiser_id;
COMMENT ON VIEW campaigns.objective_overview IS 'Each objective with its terms and the version they are at.';

-- An audience with its tags in order: the name the interface shows it under.
CREATE VIEW campaigns_audiences.audience_labels WITH (security_invoker) AS
  SELECT a.id, coalesce(string_agg(t.title, ' - ' ORDER BY at.position) || ' - ', '') || a.name AS label
    FROM campaigns_audiences.audiences a
    LEFT JOIN campaigns_audiences.audience_tags at ON at.audience_id = a.id
    LEFT JOIN campaigns_audiences.tags t ON t.id = at.tag_id
   GROUP BY a.id, a.name;

-- The way down the tenants: a parent, and the sub-tenants under it.
--
-- The walk starts at every tenant the reader may see whose own parent they may not see,
-- and at every tenant with no parent at all. A reader who may see only a sub-tenant
-- still gets a path, rooted at what they may see: the parent's title is not disclosed to
-- them, and the path stops where their sight stops.
CREATE VIEW campaigns.tenant_paths WITH (security_invoker) AS
  WITH RECURSIVE up AS (
    SELECT t.id, t.title, t.parent_id, t.title::text AS path
      FROM campaigns.tenants t
     WHERE t.parent_id IS NULL
        OR NOT EXISTS (SELECT 1 FROM campaigns.tenants p WHERE p.id = t.parent_id)
    UNION ALL
    SELECT t.id, t.title, t.parent_id, up.path || ' / ' || t.title
      FROM campaigns.tenants t JOIN up ON t.parent_id = up.id)
  SELECT id, title, path FROM up;

-- Who is in which tenant: the membership PostgreSQL keeps, said in the example's words. A
-- reader sees the tenants they may see and the memberships they may see; an administrator
-- sees them all. The membership itself is PostgreSQL's, not a table here: it is a GRANT.
CREATE VIEW campaigns.tenant_members WITH (security_invoker) AS
  SELECT t.title AS tenant, t.role::text AS group_role, m.member, m.admin_option
    FROM campaigns.tenants t
    JOIN platform.visible_memberships() m ON m.role = t.role::text;
COMMENT ON VIEW campaigns.tenant_members IS
  'The people and groups in each tenant: the memberships PostgreSQL keeps.';

-- A view belongs to the schema it sits in, so its owner is that schema's group.
ALTER VIEW campaigns.objective_overview OWNER TO campaigns_admins;
ALTER VIEW campaigns.tenant_paths OWNER TO campaigns_admins;
ALTER VIEW campaigns.tenant_members OWNER TO campaigns_admins;
ALTER VIEW campaigns_audiences.audience_labels OWNER TO campaigns_audiences_admins;

-- ---------------------------------------------------------------------------------------
-- Rights. The views are read by the same people as the tables beneath them.
GRANT SELECT ON campaigns.objective_overview, campaigns.tenant_paths, campaigns.tenant_members
  TO campaigns_planners, campaigns_viewers;
GRANT SELECT ON campaigns_audiences.audience_labels TO campaigns_planners, campaigns_viewers;
-- A viewer reads everything but the commercial terms, and this view holds them.
REVOKE SELECT ON campaigns.objective_overview FROM campaigns_viewers;
