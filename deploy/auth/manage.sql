-- The issuer, managed on the site's own pages: the `identity` schema, views over the tables the
-- issuer (packages/auth) keeps in the `auth` schema of this database.
--
-- The issuer stores what it knows in PostgreSQL (AUTH_POSTGRES_HOST), as the role `auth`,
-- whose search_path is the schema `auth`. Its `signing_keys` table holds the keys it signs
-- tokens with, so nobody is granted it. What may be managed is its other three tables, through
-- these views, by the members of `auth_admins`:
--
--   identity.providers     the upstream sign-in systems: the issuer's connectors
--   identity.applications  the clients that may ask the issuer for a token, beside the ones
--                          its configuration names, which are not here and cannot be changed
--   identity.accounts      the issuer's own accounts with a password, when they are on
--
-- And one thing is done rather than managed: identity.end_sessions(email) ends every sign-in
-- of a person, which no view can do, because the tokens themselves are kept by their hash
-- alone.
--
-- A member of auth_admins may make an account for any address, and may add a provider that
-- vouches for any address: the issuer signs a token for whoever they say, and its email claim
-- names the PostgreSQL role they sign in as. auth_admins is therefore every privilege this
-- database grants, whatever the member's own role is. Give it only to those who may already
-- read everything, and treat the tables behind these views as the keys to the database.
--
-- Each view names its rows by its own key, the column a person writes, and repeats it as `id`,
-- the column the site's pages address a row by. The issuer reads all three on every sign-in,
-- so a change is seen at once. The tables are the ones packages/auth/src/storage/tables.ts makes.
--
-- `bun run dev` applies this once the issuer has made its tables, as the server's superuser,
-- with deployment.admin naming the administrator, who is made a member of auth_admins. It is
-- not part of a deployment: there the issuer's keys belong in a database token logins cannot
-- reach.

CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA auth;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'auth_admins') THEN
    CREATE ROLE auth_admins NOLOGIN;
  END IF;
END $$;

CREATE SCHEMA identity AUTHORIZATION auth;
COMMENT ON SCHEMA identity IS 'Who may sign in, and through what: the issuer''s identity providers, applications and accounts.';

-- Everything below belongs to `auth`, so the views reach the issuer's tables with its rights
-- alone.
SET ROLE auth;

-- ---------------------------------------------------------------------------------------
-- Identity providers: the issuer's connectors.
CREATE VIEW identity.providers AS
  SELECT id, id AS connector_id, type, name, config FROM auth.connectors;
COMMENT ON VIEW identity.providers IS 'The sign-in systems the issuer sends people to. Whichever one a person uses, the token PostgreSQL receives comes from the issuer, and its email claim names their role: add only a provider you trust to vouch for every address it returns.';
COMMENT ON COLUMN identity.providers.connector_id IS 'The name in addresses, such as corporate. It cannot be local, which is the issuer''s own accounts.';
COMMENT ON COLUMN identity.providers.type IS 'The kind of provider: oidc, an OpenID Connect provider, such as Entra ID, Google, Okta or Keycloak.';
COMMENT ON COLUMN identity.providers.name IS 'The name on the sign-in button.';
COMMENT ON COLUMN identity.providers.config IS 'The provider''s settings: {"issuer": "https://login.example.com", "clientID": "…", "clientSecret": "…"}, and optionally "redirectURI" (default: <the issuer>/callback), "scopes", "insecureSkipEmailVerified", "insecureAllowHttp" (required for a provider that is not on TLS), "userNameKey" and "claimMapping".';

CREATE FUNCTION identity.write_provider() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  unknown text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM auth.connectors WHERE id = OLD.id;
    RETURN OLD;
  END IF;
  NEW.id := NEW.connector_id;
  IF NEW.id IS NULL OR NEW.id = '' OR NEW.id = 'local' THEN
    RAISE EXCEPTION 'Name the provider: any name but local, which is the issuer''s own accounts.'
      USING ERRCODE = '23514';
  END IF;
  NEW.type := coalesce(nullif(NEW.type, ''), 'oidc');
  IF NEW.type <> 'oidc' THEN
    RAISE EXCEPTION 'A provider is of type oidc: the issuer speaks OpenID Connect to every provider.'
      USING ERRCODE = '23514';
  END IF;
  NEW.name := coalesce(nullif(NEW.name, ''), NEW.id);
  NEW.config := coalesce(NEW.config, '{}');
  -- The settings packages/auth/src/config/connector.ts honours, and no others: one it would not honour
  -- is refused here rather than ignored at sign-in.
  IF jsonb_typeof(NEW.config) <> 'object' THEN
    RAISE EXCEPTION 'The provider''s settings are a JSON object.' USING ERRCODE = '23514';
  END IF;
  SELECT string_agg(key, ', ') INTO unknown
    FROM jsonb_object_keys(NEW.config) AS key
   WHERE key NOT IN ('issuer', 'clientID', 'clientSecret', 'redirectURI', 'scopes',
                     'insecureSkipEmailVerified', 'insecureAllowHttp', 'userNameKey', 'claimMapping');
  IF unknown IS NOT NULL THEN
    RAISE EXCEPTION 'Not a setting the issuer honours: %.', unknown
      USING ERRCODE = '23514',
            HINT = 'The settings are issuer, clientID, clientSecret, redirectURI, scopes, insecureSkipEmailVerified, insecureAllowHttp, userNameKey and claimMapping.';
  END IF;
  IF jsonb_typeof(NEW.config -> 'claimMapping') = 'object' THEN
    SELECT string_agg(key, ', ') INTO unknown
      FROM jsonb_object_keys(NEW.config -> 'claimMapping') AS key
     WHERE key NOT IN ('email', 'preferred_username');
    IF unknown IS NOT NULL THEN
      RAISE EXCEPTION 'Not a claim the issuer maps: %.', unknown
        USING ERRCODE = '23514', HINT = 'claimMapping may name email and preferred_username.';
    END IF;
  END IF;
  IF coalesce(NEW.config ->> 'issuer', '') = '' OR coalesce(NEW.config ->> 'clientID', '') = '' THEN
    RAISE EXCEPTION 'A provider needs its issuer and clientID.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO auth.connectors (id, type, name, config)
    VALUES (NEW.id, NEW.type, NEW.name, NEW.config);
  ELSE
    UPDATE auth.connectors
       SET id = NEW.id, type = NEW.type, name = NEW.name, config = NEW.config
     WHERE id = OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER write INSTEAD OF INSERT OR UPDATE OR DELETE ON identity.providers
  FOR EACH ROW EXECUTE FUNCTION identity.write_provider();

-- ---------------------------------------------------------------------------------------
-- Applications: the issuer's clients.
CREATE VIEW identity.applications AS
  SELECT id, id AS client_id, name, public, redirect_uris, secret,
         allowed_connectors AS allowed_providers
    FROM auth.clients;
COMMENT ON VIEW identity.applications IS 'The applications that may ask the issuer for a token. The ones its configuration names, such as this interface, are not listed here.';
COMMENT ON COLUMN identity.applications.client_id IS 'The client ID the application is configured with.';
COMMENT ON COLUMN identity.applications.public IS 'A public client, such as a page in a browser, keeps no secret and must use PKCE.';
COMMENT ON COLUMN identity.applications.redirect_uris IS 'The exact addresses the issuer may send a person back to.';
COMMENT ON COLUMN identity.applications.secret IS 'The client secret of an application that is not public. Left empty, one is made.';
COMMENT ON COLUMN identity.applications.allowed_providers IS 'The provider IDs this application may use. Empty: every provider.';

CREATE FUNCTION identity.write_application() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM auth.clients WHERE id = OLD.id;
    RETURN OLD;
  END IF;
  NEW.id := NEW.client_id;
  IF NEW.id IS NULL OR NEW.id = '' THEN
    RAISE EXCEPTION 'Name the application''s client ID.' USING ERRCODE = '23514';
  END IF;
  NEW.public := coalesce(NEW.public, false);
  NEW.secret := CASE WHEN NEW.public THEN '' ELSE coalesce(nullif(NEW.secret, ''),
    encode(auth.gen_random_bytes(24), 'hex')) END;
  NEW.name := coalesce(nullif(NEW.name, ''), NEW.id);
  NEW.redirect_uris := coalesce(NEW.redirect_uris, '{}');
  NEW.allowed_providers := coalesce(NEW.allowed_providers, '{}');
  IF TG_OP = 'INSERT' THEN
    INSERT INTO auth.clients (id, secret, name, public, redirect_uris, allowed_connectors)
    VALUES (NEW.id, NEW.secret, NEW.name, NEW.public, NEW.redirect_uris, NEW.allowed_providers);
  ELSE
    UPDATE auth.clients
       SET id = NEW.id, secret = NEW.secret, name = NEW.name, public = NEW.public,
           redirect_uris = NEW.redirect_uris, allowed_connectors = NEW.allowed_providers
     WHERE id = OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER write INSTEAD OF INSERT OR UPDATE OR DELETE ON identity.applications
  FOR EACH ROW EXECUTE FUNCTION identity.write_application();

-- ---------------------------------------------------------------------------------------
-- Accounts: the issuer's own, with a password. The password is written and never read: it is
-- kept as a bcrypt hash, which the issuer checks.
CREATE VIEW identity.accounts AS
  SELECT email AS id, email, name, username, email_verified, NULL::text AS new_password
    FROM auth.passwords;
COMMENT ON VIEW identity.accounts IS 'The issuer''s own accounts, each signing in with a password. An account signs in as the role its email names, so whoever may write here may sign in as anyone.';
COMMENT ON COLUMN identity.accounts.email IS 'The email: the role this account signs in as.';
COMMENT ON COLUMN identity.accounts.email_verified IS 'Whether the address is vouched for. Left empty, it is.';
COMMENT ON COLUMN identity.accounts.new_password IS 'Write a password to set it. It is never shown.';

CREATE FUNCTION identity.write_account() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM auth.passwords WHERE email = OLD.id;
    RETURN OLD;
  END IF;
  -- The issuer finds an account by the email in lower case.
  NEW.email := lower(NEW.email);
  NEW.id := NEW.email;
  IF NEW.id IS NULL OR NEW.id !~ '^[^@\s]+@[^@\s]+$' THEN
    RAISE EXCEPTION 'An account is named by an email address.' USING ERRCODE = '23514';
  END IF;
  NEW.name := coalesce(NEW.name, '');
  NEW.username := coalesce(nullif(NEW.username, ''), split_part(NEW.id, '@', 1));
  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.new_password, '') = '' THEN
      RAISE EXCEPTION 'Give the account a password.' USING ERRCODE = '23514';
    END IF;
    INSERT INTO auth.passwords (email, hash, username, user_id, name, email_verified)
    VALUES (NEW.id, auth.crypt(NEW.new_password, auth.gen_salt('bf', 10)), NEW.username,
            md5(NEW.id), NEW.name, NEW.email_verified);
  ELSE
    UPDATE auth.passwords
       SET email = NEW.id, name = NEW.name, username = NEW.username,
           email_verified = NEW.email_verified,
           hash = CASE WHEN coalesce(NEW.new_password, '') = '' THEN hash
             ELSE auth.crypt(NEW.new_password, auth.gen_salt('bf', 10)) END
     WHERE email = OLD.id;
  END IF;
  NEW.new_password := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER write INSTEAD OF INSERT OR UPDATE OR DELETE ON identity.accounts
  FOR EACH ROW EXECUTE FUNCTION identity.write_account();

REVOKE ALL ON FUNCTION identity.write_provider(), identity.write_application(),
  identity.write_account() FROM PUBLIC;

-- ---------------------------------------------------------------------------------------
-- Sessions: ending the sign-ins of a person.
--
-- A person's token is renewed from the refresh token the issuer keeps, without asking their
-- provider again, for as long as that token lives (AUTH_REFRESH_LIFETIME, a week by default).
-- Taking a person out of their provider therefore does not end their sign-in here: it ends
-- when the refresh token does, or here. A person whose sign-ins are ended is asked to sign in
-- again at their next renewal, and their provider is asked then.
--
-- The refresh tokens are kept by their hash alone, so there is nothing to show and nothing to
-- edit: this deletes them, and says how many there were. An address is matched whatever case
-- it is written in, because a provider may hand the issuer one case and an administrator
-- type another. The token a browser holds now is good until it expires (AUTH_TOKEN_LIFETIME,
-- an hour by default); to end that as well, set the person's PostgreSQL role to NOLOGIN, which
-- refuses every new login at once.
CREATE FUNCTION identity.end_sessions(p_email text) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ended bigint;
BEGIN
  IF coalesce(p_email, '') = '' THEN
    RAISE EXCEPTION 'Name the person whose sign-ins are to end.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM auth.refresh_tokens WHERE lower(email) = lower(p_email);
  GET DIAGNOSTICS ended = ROW_COUNT;
  RETURN ended;
END $$;
COMMENT ON FUNCTION identity.end_sessions(text) IS
  'End every sign-in of this person: the tokens that would renew their access are deleted. Returns how many were ended.';
REVOKE ALL ON FUNCTION identity.end_sessions(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.end_sessions(text) TO auth_admins;
GRANT USAGE ON SCHEMA identity TO auth_admins;
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.providers, identity.applications,
  identity.accounts TO auth_admins;

RESET ROLE;

-- The administrator manages the issuer, and may admit others to do so.
DO $$
BEGIN
  EXECUTE format('GRANT auth_admins TO %I WITH ADMIN OPTION', current_setting('deployment.admin'));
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
