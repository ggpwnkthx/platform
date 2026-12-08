-- Platform 0.7.0. Run once, as the database administrator, in a database where
-- 0002_workflow.sql has been applied. It raises the version the marker holds and adds the
-- settings: what a person has chosen for themself, kept where they sign in and not in the
-- browser they happened to choose it in.
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/migrations/0003_settings.sql
--
-- A failure rolls back the transaction. There is no down migration.
DO $$
BEGIN
  IF (SELECT version FROM platform.installation) <> '0.6.0' THEN
    RAISE EXCEPTION 'This migration upgrades an installation of 0.6.0, and this one is at %.',
      (SELECT version FROM platform.installation);
  END IF;
END $$;
SET ROLE platform_core;
ALTER TABLE platform.installation DROP CONSTRAINT installation_version_check;
UPDATE platform.installation SET version = '0.7.0';
ALTER TABLE platform.installation ADD CONSTRAINT installation_version_check
  CHECK (version = '0.7.0');

-- ---------------------------------------------------------------------------------------
-- Settings: what a person has chosen for themself.
--
-- A setting is a name and a value, of the login that wrote it: the colour scheme, the time
-- zone their dates are written in, the page they start on, the columns of a list as they
-- arranged them. The interface names them; PostgreSQL keeps them, and keeps them apart.
--
--   * a setting is its writer's (role, stamped from session_user), and nobody else's: there
--     is no sharing, and an operator reads no more of them than anybody does;
--   * row security is forced, so the owner of the table is held to the same rule. Only a
--     superuser and a role with BYPASSRLS are not, as they are held to no policy at all;
--   * the role is a name, as a layout's maker is: a role that is renamed leaves its settings
--     behind, and the defaults are what it finds.
--
-- Nothing here grants or refuses anything: a setting changes what a person is shown, never
-- what they may read or write. They keep no versions: a setting is not a row of the site's,
-- and what it was last week is nobody's question.
CREATE TABLE platform.settings (
  role text NOT NULL DEFAULT session_user,
  name text NOT NULL,
  value jsonb NOT NULL,
  PRIMARY KEY (role, name),
  CONSTRAINT settings_role_check CHECK (octet_length(role) BETWEEN 1 AND 63),
  CONSTRAINT settings_name_check CHECK (octet_length(name) BETWEEN 1 AND 128),
  CONSTRAINT settings_value_check CHECK (octet_length(value::text) <= 65536)
);
COMMENT ON TABLE platform.settings IS
  'What each person has chosen for themself: read and written by that person alone.';
ALTER TABLE platform.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.settings FORCE ROW LEVEL SECURITY;

-- One rule for every statement: the row is the caller's, before the write and after it, so
-- a setting can be neither read, nor written for, nor handed to, anybody else.
CREATE POLICY settings_own ON platform.settings FOR ALL TO platform_users
  USING (role = session_user)
  WITH CHECK (role = session_user);

-- Two hundred settings of one person: enough for every list they have arranged, and few
-- enough that the table is not somewhere to keep data. A setting written again is not one
-- more, so the one being written is not counted.
CREATE FUNCTION platform.setting_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.settings
       WHERE role = session_user AND name <> NEW.name) >= 200 THEN
    RAISE EXCEPTION 'A person may keep two hundred settings, and no more.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_setting_limit BEFORE INSERT ON platform.settings
  FOR EACH ROW EXECUTE FUNCTION platform.setting_limit();

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.settings TO platform_users;
REVOKE ALL ON FUNCTION platform.setting_limit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.setting_limit() TO platform_users;

RESET ROLE;
