# @platform/auth

The OpenID Connect issuer PostgreSQL trusts. A person signs in here, with a password or
through an upstream identity provider, and gets a signed token whose `email` claim names
their PostgreSQL role; PostgreSQL's `pg_oidc_validator` checks the token and logs them in.
It is TypeScript for Bun, with two dependencies of its own — [openid-client](https://github.com/panva/openid-client)
for the sign-in with an upstream provider and [jose](https://github.com/panva/jose) for the
tokens it signs — and it does what the platform asks of an issuer and nothing more. It is the
front door: it counts and logs failed sign-ins and refuses an address or account that fails
too often (see [Failed sign-ins](#failed-sign-ins)).

It took Dex's place in the platform. Its configuration keys are named as Dex's were, but it
is not a Dex replacement: it honours exactly the settings listed below, and refuses any
other where it would change who may sign in. Its pages are not Dex's: the issuer says which
page and what is on it, and a site's build draws them ([The pages](#the-pages)).

## Run

```bash
bun packages/auth/src/main.ts serve packages/auth/config.example.yaml
docker build --target auth -t platform-auth .    # from the repository root
bun test packages/auth
```

The platform's stacks run the root Dockerfile's `auth` image with
[`deploy/auth/config.ts`](../../deploy/auth/config.ts), which reads the environment and serves
the sign-in pages the site's build wrote: the Compose stack on SQLite, `bun run dev` on
PostgreSQL.

## What the platform asks of an issuer

| The platform's                           | Asks for                                                                                                                   | Here                                                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Interface (`packages/ui`, openid-client) | Discovery, authorization code with PKCE as a public client, a signed token whose `email` names the role, CORS for the site | `/.well-known/openid-configuration`, `/auth`, `/token`, `web.allowedOrigins`    |
| The same interface, later                | A new token, without the person's connector being asked again                                                              | The refresh token grant, with a refresh token beside every token                |
| psql (libpq 18)                          | Device authorization, with no scope (the server's rule says `scope=""`)                                                    | `/device/code`, `/device`, the device-code grant; no scope means `openid email` |
| PostgreSQL (`pg_oidc_validator`)         | A JWT with a `kid`, published with `use`, `kid` and `kty`; `iss` equal to the issuer; a live `exp`; the `email` claim      | RS256 access and ID tokens, the key kept in storage, `/keys`                    |
| Compose stack                            | One container, SQLite, a local break-glass account from `AUTH_ADMIN_HASH`, the site's pages                                | `storage.type: sqlite3`, `staticPasswords` with `hashFromEnv`, `frontend.dir`   |
| `bun run dev`                            | PostgreSQL storage over the socket, tables the administrator manages with SQL                                              | `storage.type: postgres`, plain tables (below) read on every sign-in            |
| Sign-in pages (`packages/ui`)            | Pages in the interface's components and the site's theme, built with the site                                              | [The pages](#the-pages)                                                         |
| Identity providers                       | Upstream sign-in a company already has                                                                                     | The `oidc` connector                                                            |
| The front door                           | Guessing stopped, and a record of who tried                                                                                | [Failed sign-ins](#failed-sign-ins)                                             |

The tests check each of these against the real consumer: openid-client as the interface
calls it, the HTTP exchanges of libpq 18's `oauth-curl.c`, PostgreSQL 18 with
`pg_oidc_validator` in Docker, and the Campaigns site's pages.

### Not here

The consent screen, sessions and logout, userinfo, introspection and revocation, second
factors, and an HTTPS listener (terminate TLS in front, as the platform's Traefik does). Of
upstream sign-in, OpenID Connect alone: no LDAP or Active Directory, no SAML, and no GitHub,
which signs people in with OAuth 2 but not OpenID Connect. Nor a provider's groups: a
person's role is the email the provider vouches for, and what the role may do is
PostgreSQL's business.

A configuration that asks for one of these is refused at start, as is a connector setting
the issuer does not honour; an unknown top-level key is reported and ignored.

What is in flight (sign-ins, codes, device codes) is held in memory, so one process serves an
issuer. A restart loses only the sign-ins under way; tokens survive it.

### The refresh token

The token a person signs in with ends, as every token does. The refresh token that comes
with it renews it, so that a reader stays signed in while they work, and their connector is
not asked again for a token the database has already accepted.

It is good once: every use gives another one, and the old one is remembered as used. A used
token that is presented again was copied, so every token of that person for that client ends
and the person signs in again. The issuer keeps the hash of the token and nothing else, so a
copy of its table is no use to anyone, and the token is bound to the client it was given to.

## Configuration

YAML or JSON, or a TypeScript/JavaScript module whose default export is the configuration
(or a function that returns it), as [`deploy/auth/config.ts`](../../deploy/auth/config.ts) is.
See [`config.example.yaml`](config.example.yaml).

| Key                                   |                                                                                                                                                                                                                                                                       |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issuer`                              | Required. Exactly what tokens carry as `iss`; a path prefixes every endpoint.                                                                                                                                                                                         |
| `storage`                             | `sqlite3` (`config.file`), `postgres` (`config.host`, a directory for a socket, `port`, `database`, `user`, `password`, `ssl.mode`, `ssl.caFile`), or `memory`.                                                                                                       |
| `web.http`, `web.allowedOrigins`      | Listen address; the browser origins allowed on discovery, keys, token and device code.                                                                                                                                                                                |
| `web.trustedProxies`                  | The addresses of the proxies in front, whose `X-Forwarded-For` is believed. Default: none, so the peer is the person.                                                                                                                                                 |
| `frontend`                            | `dir` (the built pages), `issuer` (the name on the plain pages), `extra` (values the pages are given). Any other key is reported and ignored.                                                                                                                         |
| `expiry`                              | `idTokens` (default 24h), `authRequests` (24h), `deviceRequests` (5m), `refreshTokens` (168h), as Go durations.                                                                                                                                                       |
| `staticClients`                       | `id`, `name`, `secret` or `public: true`, `redirectURIs`, `allowedConnectors`.                                                                                                                                                                                        |
| `connectors`                          | `type: oidc`, `id`, `name`, `config`: `issuer`, `clientID`, `clientSecret`, `redirectURI` (default `<issuer>/callback`), `scopes`, `insecureSkipEmailVerified`, `userNameKey`, `claimMapping.email`, `claimMapping.preferred_username`. Any other setting is refused. |
| `enablePasswordDB`, `staticPasswords` | The `local` connector; `email`, `hash` or `hashFromEnv`, `username`, `userID`.                                                                                                                                                                                        |

`$NAME` and `${NAME}` in `storage` and `connectors` read the environment.
`oauth2.responseTypes` may only be `[code]`; `oauth2.skipApprovalScreen` is accepted, and
always true.

## Storage

The issuer makes these tables and writes only `signing_keys` and `refresh_tokens`. The other
three are read on every sign-in, so a row an administrator writes is used at once. In
PostgreSQL the lists are `text[]` and `config` is `jsonb`; in SQLite both are JSON text.
With PostgreSQL storage,
[`deploy/auth/manage.sql`](../../deploy/auth/manage.sql) puts views over the last three in an
`identity` schema, which the interface shows under Tables → Sign-in.

```sql
signing_keys (id text PRIMARY KEY, jwk text, created bigint)          -- private: never grant it
clients      (id text PRIMARY KEY, secret text, name text, public boolean,
              redirect_uris text[], allowed_connectors text[])
connectors   (id text PRIMARY KEY, type text, name text, config jsonb)  -- type: oidc
passwords    (email text PRIMARY KEY, hash text, username text, user_id text,
              name text, email_verified boolean)                        -- hash: bcrypt, $2a$ $2b$ $2y$
refresh_tokens (id text PRIMARY KEY, client_id text, family text, connector_id text,
              user_id text, username text, preferred_username text, name text, email text,
              email_verified boolean, auth_time bigint, scopes text, created bigint,
              expires bigint, used bigint)                              -- id: the hash of the token
```

An email is looked up in lower case, and `email_verified` left NULL counts as verified.
pgcrypto's `crypt(password, gen_salt('bf'))` writes a hash the issuer accepts.

## Tokens

The access token and the ID token are RS256 JWTs with the same claims: `iss`, `sub`, `aud`
(the client), `iat`, `exp`, and with the `email` scope `email` and `email_verified`; with
`profile`, `name` and `preferred_username`. The access token adds `scope`; the ID token adds
`auth_time` and the request's `nonce`. `sub` is the value Dex gave the same account (its
protobuf of user and connector IDs), so a subject recorded while the platform ran Dex still
matches.

The signing key is made on the first start and kept in storage. Every key there is published
and the newest signs. The keys are read when the issuer starts: to rotate, insert a new key
and restart it, then, once the tokens the old key signed have expired, delete that key and
restart it again.

A refresh token comes with the token a person signs in with, and renews it: the same claims,
a new `exp`, and the time of the original sign-in in `auth_time`. It is opaque, and of no
use to anyone but the client it was given to.

## Failed sign-ins

A wrong password, an unknown account and a wrong device code are each logged as one JSON
line on standard output, with the address it came from:

```json
{
  "time": "…",
  "msg": "sign-in refused",
  "account": "admin@example.test",
  "address": "198.51.100.1",
  "reason": "wrong password"
}
```

`reason` is `wrong password`, `no such account` or `too many failures`; device codes log
`device code refused`. A login that is not an email address is logged as `(not an address)`,
since people type passwords there. A sign-in that succeeds is logged as `signed in`, with its
connector, client and address.

Failures are counted over 15 minutes. Past 20 from one address (password sign-ins and device
codes together), or 50 at one account from anywhere, the next attempt is answered with 429
and `Retry-After`, before the password is checked, until the oldest counted failure is 15
minutes old. A success does not clear the count. The limit on an account is the one an
attacker can spend: 50 wrong guesses from three addresses keep that account out for up to 15
minutes, the break-glass one included. The counts are held in memory, so a restart clears
them.

The address is the peer's, unless the peer is one of `web.trustedProxies`: then it is the
right-most address in `X-Forwarded-For` that is not a trusted proxy, so an address a client
wrote there itself is never the one used. The platform's configuration trusts the loopback,
where its edge is.

## The pages

The issuer says which page to show and what is on it, as a `Page` ([`src/pages/index.ts`](src/pages/index.ts)):

| Page          | What is on it                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `choose`      | `choices` (each `id`, `name`, `type`, `url`): the ways to sign in, when there is more than one |
| `password`    | `action`, `back`, `username`, `invalid`; the form posts `login` and `password` to `action`     |
| `device`      | `action`, `userCode`, `invalid`; the form posts `user_code` to `action`                        |
| `device-done` | `client`, the application's name                                                               |
| `error`       | `status`, `title` (the status's name), `message`                                               |

and every page gets `extra`, the configuration's `frontend.extra` as it is. The platform's
stacks set two: `site`, the site's address, and with the local break-glass account, `admin`,
the address the password form opens with.

`frontend.dir` is a build of the pages: a folder with an `index.html` and the files it
names. Every page is that one document, with a `<base>` at the issuer's path, so its
relative addresses (`./assets/…`) reach the folder's files from any page, and the page's
state as JSON in `<script type="application/json" id="sign-in-state">`, written so that no
value can close the element. The forms are plain forms that post to the issuer, so what the
issuer reads does not depend on the pages. The folder's files are served at the issuer's
path (`index.html` itself is not; what the build names under `assets/` is cached for good),
and `robots.txt` asks search engines to stay away unless the folder has its own. The pages
are sent with a policy that loads scripts, styles, fonts and images from the issuer alone;
`form-action` is left open, because a form's answer leads on to the application.

The platform's pages are built by [`@platform/ui`](../ui/README.md#the-sign-in-pages) with the
site, in the interface's components and the site's theme, into `<site>/.dist-auth`, which
[`deploy/auth/config.ts`](../../deploy/auth/config.ts) serves. Without `frontend.dir` the pages
are plain HTML forms with the same names and addresses, unstyled: the issuer on its own, as
its tests sign in through it.

## Tests

```bash
bun test packages/auth                                            # flows, pages, SQLite, configuration
AUTH_TEST_POSTGRES=/var/run/postgresql bun test packages/auth     # plus PostgreSQL over its socket
AUTH_TEST_VALIDATOR=1 bun test packages/auth/test/validator.test.ts  # PostgreSQL 18 + pg_oidc_validator, in Docker
```
