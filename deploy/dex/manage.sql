-- Dex, managed on the site's own pages: the `identity` schema, views over the tables Dex keeps
-- in the `dex` schema of this database.
--
-- Dex stores what it knows in PostgreSQL (storage type postgres), as the role `dex`, whose
-- search_path is the schema `dex`. Its tables are its own business and nobody is granted them:
-- they hold the keys it signs tokens with, and the codes and tokens it has issued. What may be
-- managed is three of them, through these views, by the members of `dex_admins`:
--
--   identity.providers     the upstream sign-in systems: Dex's connectors
--   identity.applications  the clients that may ask Dex for a token, beside the ones its
--                          configuration file names, which are not here and cannot be changed
--   identity.accounts      Dex's own accounts with a password, when its password database is on
--
-- Each view names its rows by its own key, the column a person writes, and repeats it as `id`,
-- the column the site's pages address a row by. Dex reads all three on every sign-in, so a
-- change is seen at once. The views keep to the
-- columns of Dex v2.46.1, the image deploy/compose/compose.yaml names by digest: these are
-- Dex's storage, not an interface it publishes, so a new Dex is checked against this file.
--
-- `bun run dev` applies this once Dex has made its tables, as the server's superuser, with
-- deployment.admin naming the administrator, who is made a member of dex_admins. It is not
-- part of a deployment: there the issuer's keys belong in a database token logins cannot reach.

CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA dex;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dex_admins') THEN
    CREATE ROLE dex_admins NOLOGIN;
  END IF;
END $$;

CREATE SCHEMA identity AUTHORIZATION dex;
COMMENT ON SCHEMA identity IS 'Who may sign in, and through what: the issuer''s identity providers, applications and accounts.';

-- Everything below belongs to `dex`, so the views reach Dex's tables with its rights alone.
SET ROLE dex;

-- Dex keeps its lists and documents as JSON in bytea.
CREATE FUNCTION identity.json_of(value bytea) RETURNS jsonb
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog
  RETURN CASE WHEN value IS NULL THEN NULL ELSE convert_from(value, 'UTF8')::jsonb END;
CREATE FUNCTION identity.bytes_of(value jsonb) RETURNS bytea
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog
  RETURN CASE WHEN value IS NULL THEN NULL ELSE convert_to(value::text, 'UTF8') END;
CREATE FUNCTION identity.list_of(value bytea) RETURNS text[]
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog
  RETURN CASE WHEN jsonb_typeof(identity.json_of(value)) = 'array'
    THEN ARRAY(SELECT jsonb_array_elements_text(identity.json_of(value))) ELSE '{}' END;
CREATE FUNCTION identity.bytes_of(value text[]) RETURNS bytea
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog
  RETURN identity.bytes_of(to_jsonb(coalesce(value, '{}')));
REVOKE ALL ON FUNCTION identity.json_of(bytea), identity.bytes_of(jsonb), identity.list_of(bytea),
  identity.bytes_of(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.json_of(bytea), identity.bytes_of(jsonb),
  identity.list_of(bytea), identity.bytes_of(text[]) TO dex_admins;

-- ---------------------------------------------------------------------------------------
-- Identity providers: Dex's connectors. Dex opens a connector again when its
-- resource_version changes, so every write gives it a new one.
CREATE VIEW identity.providers AS
  SELECT id, id AS connector_id, type, name, identity.json_of(config) AS config FROM dex.connector;
COMMENT ON VIEW identity.providers IS 'The sign-in systems Dex sends people to. Whichever one a person uses, the token PostgreSQL receives comes from Dex, and its email claim names their role: add only a provider you trust to vouch for every address it returns.';
COMMENT ON COLUMN identity.providers.connector_id IS 'The name in addresses, such as corporate. It cannot be local, which is Dex''s own accounts.';
COMMENT ON COLUMN identity.providers.type IS 'Dex''s connector type: oidc, oauth, github, gitlab, google, microsoft, ldap, saml, bitbucket-cloud, gitea, openshift, linkedin, keystone, atlassian-crowd or authproxy.';
COMMENT ON COLUMN identity.providers.name IS 'The name on the sign-in button.';
COMMENT ON COLUMN identity.providers.config IS 'The connector''s settings, as Dex documents them for its type. An oidc provider: {"issuer": "https://login.example.com", "clientID": "…", "clientSecret": "…", "redirectURI": "<the issuer>/callback"}.';

CREATE FUNCTION identity.write_provider() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM dex.connector WHERE id = OLD.id;
    RETURN OLD;
  END IF;
  NEW.id := NEW.connector_id;
  IF NEW.id IS NULL OR NEW.id = '' OR NEW.id = 'local' THEN
    RAISE EXCEPTION 'Name the provider: any name but local, which is Dex''s own accounts.'
      USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO dex.connector (id, type, name, resource_version, config)
    VALUES (NEW.id, NEW.type, coalesce(NEW.name, NEW.id), gen_random_uuid()::text,
            identity.bytes_of(coalesce(NEW.config, '{}')));
  ELSE
    UPDATE dex.connector
       SET id = NEW.id, type = NEW.type, name = coalesce(NEW.name, NEW.id),
           config = identity.bytes_of(coalesce(NEW.config, '{}')),
           resource_version = gen_random_uuid()::text
     WHERE id = OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER write INSTEAD OF INSERT OR UPDATE OR DELETE ON identity.providers
  FOR EACH ROW EXECUTE FUNCTION identity.write_provider();

-- ---------------------------------------------------------------------------------------
-- Applications: Dex's clients.
CREATE VIEW identity.applications AS
  SELECT id, id AS client_id, name, public, identity.list_of(redirect_uris) AS redirect_uris, secret,
         identity.list_of(allowed_connectors) AS allowed_providers
    FROM dex.client;
COMMENT ON VIEW identity.applications IS 'The applications that may ask Dex for a token. The ones Dex''s configuration names, such as this interface, are not listed here.';
COMMENT ON COLUMN identity.applications.client_id IS 'The client ID the application is configured with.';
COMMENT ON COLUMN identity.applications.public IS 'A public client, such as a page in a browser, keeps no secret and must use PKCE.';
COMMENT ON COLUMN identity.applications.redirect_uris IS 'The exact addresses Dex may send a person back to.';
COMMENT ON COLUMN identity.applications.secret IS 'The client secret of an application that is not public. Left empty, one is made.';
COMMENT ON COLUMN identity.applications.allowed_providers IS 'The provider IDs this application may use. Empty: every provider.';

CREATE FUNCTION identity.write_application() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  allowed bytea;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM dex.client WHERE id = OLD.id;
    RETURN OLD;
  END IF;
  NEW.id := NEW.client_id;
  IF NEW.id IS NULL OR NEW.id = '' THEN
    RAISE EXCEPTION 'Name the application''s client ID.' USING ERRCODE = '23514';
  END IF;
  NEW.public := coalesce(NEW.public, false);
  NEW.secret := CASE WHEN NEW.public THEN '' ELSE coalesce(nullif(NEW.secret, ''),
    encode(dex.gen_random_bytes(24), 'hex')) END;
  allowed := CASE WHEN cardinality(NEW.allowed_providers) > 0
    THEN identity.bytes_of(NEW.allowed_providers) END;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO dex.client (id, secret, redirect_uris, trusted_peers, public, name, logo_url,
                            allowed_connectors)
    VALUES (NEW.id, NEW.secret, identity.bytes_of(NEW.redirect_uris), identity.bytes_of('{}'::text[]),
            NEW.public, coalesce(NEW.name, NEW.id), '', allowed);
  ELSE
    UPDATE dex.client
       SET id = NEW.id, secret = NEW.secret, redirect_uris = identity.bytes_of(NEW.redirect_uris),
           public = NEW.public, name = coalesce(NEW.name, NEW.id), allowed_connectors = allowed
     WHERE id = OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER write INSTEAD OF INSERT OR UPDATE OR DELETE ON identity.applications
  FOR EACH ROW EXECUTE FUNCTION identity.write_application();

-- ---------------------------------------------------------------------------------------
-- Accounts: Dex's own, with a password. The password is written and never read: it is kept
-- as a bcrypt hash, which Dex checks.
CREATE VIEW identity.accounts AS
  SELECT email AS id, email, name, username, email_verified, NULL::text AS new_password
    FROM dex.password;
COMMENT ON VIEW identity.accounts IS 'Dex''s own accounts, each signing in with a password. An account signs in as the role its email names.';
COMMENT ON COLUMN identity.accounts.email IS 'The email: the role this account signs in as.';
COMMENT ON COLUMN identity.accounts.new_password IS 'Write a password to set it. It is never shown.';

CREATE FUNCTION identity.write_account() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM dex.password WHERE email = OLD.id;
    RETURN OLD;
  END IF;
  -- Dex finds an account by the email in lower case.
  NEW.email := lower(NEW.email);
  NEW.id := NEW.email;
  IF NEW.id IS NULL OR NEW.id !~ '^[^@\s]+@[^@\s]+$' THEN
    RAISE EXCEPTION 'An account is named by an email address.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.new_password, '') = '' THEN
      RAISE EXCEPTION 'Give the account a password.' USING ERRCODE = '23514';
    END IF;
    INSERT INTO dex.password (email, hash, username, user_id, name, email_verified)
    VALUES (NEW.id, convert_to(dex.crypt(NEW.new_password, dex.gen_salt('bf', 10)), 'UTF8'),
            coalesce(nullif(NEW.username, ''), split_part(NEW.id, '@', 1)), md5(NEW.id),
            coalesce(NEW.name, ''), NEW.email_verified);
  ELSE
    UPDATE dex.password
       SET email = NEW.id, name = coalesce(NEW.name, ''),
           username = coalesce(nullif(NEW.username, ''), split_part(NEW.id, '@', 1)),
           email_verified = NEW.email_verified,
           hash = CASE WHEN coalesce(NEW.new_password, '') = '' THEN hash
             ELSE convert_to(dex.crypt(NEW.new_password, dex.gen_salt('bf', 10)), 'UTF8') END
     WHERE email = OLD.id;
  END IF;
  NEW.new_password := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER write INSTEAD OF INSERT OR UPDATE OR DELETE ON identity.accounts
  FOR EACH ROW EXECUTE FUNCTION identity.write_account();

REVOKE ALL ON FUNCTION identity.write_provider(), identity.write_application(),
  identity.write_account() FROM PUBLIC;
GRANT USAGE ON SCHEMA identity TO dex_admins;
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.providers, identity.applications,
  identity.accounts TO dex_admins;

RESET ROLE;

-- The administrator manages the issuer, and may admit others to do so.
DO $$
BEGIN
  EXECUTE format('GRANT dex_admins TO %I WITH ADMIN OPTION', current_setting('deployment.admin'));
END $$;

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('schema', 'identity', NULL, NULL, 'display_name', '"Sign-in"'),
  ('table', 'identity', 'providers', NULL, 'display_name', '"Identity providers"'),
  ('table', 'identity', 'applications', NULL, 'display_name', '"Applications"'),
  ('table', 'identity', 'accounts', NULL, 'display_name', '"Accounts"'),
  ('column', 'identity', 'applications', 'client_id', 'display_name', '"Client ID"'),
  ('column', 'identity', 'applications', 'redirect_uris', 'display_name', '"Redirect URIs"'),
  ('column', 'identity', 'providers', 'connector_id', 'display_name', '"Provider ID"');
