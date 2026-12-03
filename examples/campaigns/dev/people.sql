-- The example's people, for PostgreSQL in the page alone (platform.json's `pglite.sql`): the
-- dev mode, the tests and the browser checks. A server is given none of them: its people are
-- the ones its administrator makes, and they sign in through the issuer.
--
-- Run last, as the superuser, after sql/demo.sql.

DO $$
DECLARE
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['alice@example.com', 'bob@example.com', 'carol@example.com']
  LOOP
    -- pg_roles, not to_regrole: a name with an @ in it is not an identifier to parse.
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name) THEN
      EXECUTE format('CREATE ROLE %I LOGIN', name);
    END IF;
    EXECUTE format('GRANT platform_users TO %I', name);
  END LOOP;
END $$;

GRANT campaigns_planners TO "alice@example.com", "bob@example.com";
GRANT campaigns_viewers TO "carol@example.com";
GRANT tenant_northwind TO "alice@example.com";
GRANT tenant_contoso TO "bob@example.com";
GRANT tenant_northwind_west TO "carol@example.com";

-- The contracts' contacts are people, so they come with them.
INSERT INTO campaigns.contract_contacts (contract_id, person, duty)
SELECT c.id, p.person, p.duty FROM campaigns.contracts c
  JOIN (VALUES
    ('NW-2026-014 Mor Furniture spring', 'alice@example.com', 'project manager'),
    ('NW-2026-014 Mor Furniture spring', 'carol@example.com', 'designer'),
    ('NW-2026-021 Closets Portland', 'alice@example.com', 'ad ops'),
    ('NWW-2026-003 Spencer holiday run', 'alice@example.com', 'project manager'),
    ('NWW-2026-003 Spencer holiday run', 'carol@example.com', 'ad ops'),
    ('CT-2026-101 Mattress launch', 'bob@example.com', 'project manager')
  ) AS p(label, person, duty) ON p.label = c.label;
