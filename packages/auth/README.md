# @platform/auth

The OpenID Connect issuer PostgreSQL trusts. A person signs in here, with a password or
through an upstream identity provider, and gets a signed token whose `email` claim names
their PostgreSQL role; PostgreSQL's `pg_oidc_validator` checks the token and logs them in.
It is TypeScript for Bun, with no dependencies of its own, and it does what the platform
asks of an issuer and nothing more. It is the front door: it counts and logs failed sign-ins
and refuses an address or account that fails too often (see [Failed sign-ins](#failed-sign-ins)).

It took Dex's place in the platform. Its configuration keys and page templates are named
and written as Dex's were, but it is not a Dex replacement: it honours exactly the settings
listed below, and refuses any other where it would change who may sign in.

## Run

```bash
bun packages/auth/src/main.ts serve packages/auth/config.example.yaml
docker build --target auth -t platform-auth .    # from the repository root
bun test packages/auth
```

The platform's stacks run the root Dockerfile's `auth` image with
[`deploy/auth/config.ts`](../../deploy/auth/config.ts), which reads the environment and the
site's `platform.json`: the Compose stack on SQLite, `bun run dev` on PostgreSQL.

## What the platform asks of an issuer

| The platform's                           | Asks for                                                                                                                   | Here                                                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Interface (`packages/ui`, openid-client) | Discovery, authorization code with PKCE as a public client, a signed token whose `email` names the role, CORS for the site | `/.well-known/openid-configuration`, `/auth`, `/token`, `web.allowedOrigins`    |
| psql (libpq 18)                          | Device authorization, with no scope (the server's rule says `scope=""`)                                                    | `/device/code`, `/device`, the device-code grant; no scope means `openid email` |
| PostgreSQL (`pg_oidc_validator`)         | A JWT with a `kid`, published with `use`, `kid` and `kty`; `iss` equal to the issuer; a live `exp`; the `email` claim      | RS256 access and ID tokens, the key kept in storage, `/keys`                    |
| Compose stack                            | One container, SQLite, a local break-glass account from `AUTH_ADMIN_HASH`, the site's pages                                | `storage.type: sqlite3`, `staticPasswords` with `hashFromEnv`, `frontend.dir`   |
| `bun run dev`                            | PostgreSQL storage over the socket, tables the administrator manages with SQL                                              | `storage.type: postgres`, plain tables (below) read on every sign-in            |
| Site pages (`examples/*/auth`)           | A `web/` folder of Go templates and files that replace the built-in ones                                                   | [The pages](#the-pages)                                                         |
| Identity providers                       | Upstream sign-in a company already has                                                                                     | The `oidc` connector                                                            |
| The front door                           | Guessing stopped, and a record of who tried                                                                                | [Failed sign-ins](#failed-sign-ins)                                             |

The tests check each of these against the real consumer: openid-client as the interface
calls it, the HTTP exchanges of libpq 18's `oauth-curl.c`, PostgreSQL 18 with
`pg_oidc_validator` in Docker, and the Campaigns site's pages.

### Not here

Refresh tokens, the consent screen, sessions and logout, userinfo, introspection and
revocation, second factors, and an HTTPS listener (terminate TLS in front, as the platform's
Traefik does). Of upstream sign-in, OpenID Connect alone: no LDAP or Active Directory, no
SAML, and no GitHub, which signs people in with OAuth 2 but not OpenID Connect. Nor a
provider's groups: a person's role is the email the provider vouches for, and what the role
may do is PostgreSQL's business.

A configuration that asks for one of these is refused at start, as is a connector setting
the issuer does not honour; an unknown top-level key is reported and ignored.

What is in flight (sign-ins, codes, device codes) is held in memory, so one process serves an
issuer. A restart loses only the sign-ins under way; tokens survive it.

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
| `frontend`                            | `dir`, `issuer` (the name on the pages), `theme`, `themeDir` (a theme folder of its own, in place of `theme`), `logoURL`, `extra`. |
| `expiry`                              | `idTokens` (default 24h), `authRequests` (24h), `deviceRequests` (5m), as Go durations.                                                                                                                                                                               |
| `staticClients`                       | `id`, `name`, `secret` or `public: true`, `redirectURIs`, `allowedConnectors`.                                                                                                                                                                                        |
| `connectors`                          | `type: oidc`, `id`, `name`, `config`: `issuer`, `clientID`, `clientSecret`, `redirectURI` (default `<issuer>/callback`), `scopes`, `insecureSkipEmailVerified`, `userNameKey`, `claimMapping.email`, `claimMapping.preferred_username`. Any other setting is refused. |
| `enablePasswordDB`, `staticPasswords` | The `local` connector; `email`, `hash` or `hashFromEnv`, `username`, `userID`.                                                                                                                                                                                        |

`$NAME` and `${NAME}` in `storage` and `connectors` read the environment.
`oauth2.responseTypes` may only be `[code]`; `oauth2.skipApprovalScreen` is accepted, and
always true.

## Storage

The issuer makes these tables and writes only `signing_keys`. The other three are read on
every sign-in, so a row an administrator writes is used at once. In PostgreSQL the lists are
`text[]` and `config` is `jsonb`; in SQLite both are JSON text. With PostgreSQL storage,
[`deploy/auth/manage.sql`](../../deploy/auth/manage.sql) puts views over the last three in an
`identity` schema, which the interface shows under Tables → Sign-in.

```sql
signing_keys (id text PRIMARY KEY, jwk text, created bigint)          -- private: never grant it
clients      (id text PRIMARY KEY, secret text, name text, public boolean,
              redirect_uris text[], allowed_connectors text[])
connectors   (id text PRIMARY KEY, type text, name text, config jsonb)  -- type: oidc
passwords    (email text PRIMARY KEY, hash text, username text, user_id text,
              name text, email_verified boolean)                        -- hash: bcrypt, $2a$ $2b$ $2y$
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

A site customizes the sign-in pages with a folder laid out as [`web/`](web) (`templates/`,
`static/`, `themes/<name>/`, `robots.txt`), named by `frontend.dir` (in a site's
`platform.json`, `auth.web`): each file there replaces the package's own at the same path.
The issuer draws five pages, with this data:

| Template              | Data                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `login.html`          | `.Connectors` (each `.ID`, `.Name`, `.Type`, `.URL`)                                           |
| `password.html`       | `.PostURL`, `.BackLink`, `.Username`, `.UsernamePrompt`, `.Invalid`; posts `login`, `password` |
| `device.html`         | `.PostURL`, `.UserCode`, `.Invalid`; posts `user_code`                                         |
| `device_success.html` | `.ClientName`                                                                                  |
| `error.html`          | `.ErrType`, `.ErrMsg`                                                                          |

and every one gets `.ReqPath`. Templates are the part of Go's `html/template` that pages use:
fields, variables, pipes, parentheses, `if`/`else if`/`else`, `range` (with `else`), `with`,
`template "name" .`, comments and `{{-`/`-}}` trimming; the functions `issuer`, `logo`,
`url .ReqPath "<path>"` and `extra "<key>"`; Go's `and`, `or`, `not`, `eq`, `ne`, `len`,
`index`, `print`; and Sprig's `default`, `lower`, `upper`, `title`, `trim`. Everything written
is HTML-escaped. A template that calls a function or template the issuer lacks stops it at
start. The built-in password form opens with `extra "admin"` filled in when the
configuration sets it, as the local Compose stack does for its break-glass account; a site's
own `password.html` should keep that. The header links to the site when `extra "site"` is
set, and takes its icon from `extra "favicon"` when that is set (`theme/favicon.svg`
otherwise); the footer shows `extra "notice"` and a help link (`help`, `helpLabel`).

### Themes

`static/main.css` lays the pages out with the `auth-*` classes, and `static/look.css` gives
them and the `theme-*` classes their look, entirely in `--auth-*` variables: `page`,
`paper`, `ink`, `muted`, `line`, `field`, `accent`, `accent-hover`, `on-accent`, `ring`,
`link`, `danger`, `danger-paper`, `font`, `font-headings`, `font-mono`, `heading-weight`,
`radius` and `radius-panel`. A theme is a folder served at `theme/`: its `styles.css`,
loaded last, sets those variables (and may restyle any class), beside its logo, icon and
fonts. The built-in themes, `light` and `dark`, are the variables alone. `frontend.theme`
names a folder under `themes/` (the site's or the package's); `frontend.themeDir` names a
folder anywhere instead.

A site built with [`@platform/ui`](../ui/README.md#a-sites-own-look) does not write one:
its build writes the issuer's theme from the interface's theme into `<site>/.dist-auth`
(the variables, the fonts, the logo and icon, and `theme.json` naming them), and
[`deploy/auth/config.ts`](../../deploy/auth/config.ts) serves it as `themeDir`, with the
site's name and logo, so the sign-in pages and the interface share one look.

## Tests

```bash
bun test packages/auth                                            # flows, pages, SQLite, configuration
AUTH_TEST_POSTGRES=/var/run/postgresql bun test packages/auth     # plus PostgreSQL over its socket
AUTH_TEST_VALIDATOR=1 bun test packages/auth/test/validator.test.ts  # PostgreSQL 18 + pg_oidc_validator, in Docker
```
