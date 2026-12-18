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

## The client

The issuer has a client as well: `@platform/auth/client`, the browser's half of it, in
[`src/client.ts`](src/client.ts). A site signs in with it, and draws the issuer's pages
with it, in a few lines:

| Call                             | What it does                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `signIn(config)`                 | Leaves for the issuer: the authorization code with PKCE, as a public client. The verifier and the state stay in the tab. |
| `signedIn(config, url)`          | The issuer's answer: the code is exchanged for the tokens, or nothing when the address carries none.                     |
| `renewed(config, refresh)`       | A new token, from the refresh token: the reader is signed in again without being asked.                                  |
| `page(config, handle)`           | The page the issuer says is to be shown, and what is on it.                                                              |
| `answer(config, handle, fields)` | The answer to that page: where the browser goes next.                                                                    |

The tokens it hands back are the platform's: the access token is the login, which the
database checks for itself. What a site does with them — which sign-in it keeps, and for
how long — is the site's own business; the [interface](../ui/README.md) keeps one in the
browser's session storage, and so does the
[SQL terminal example](../../examples/sql-terminal/README.md#follow-the-sign-in).

## Run

```bash
bun packages/auth/src/main.ts serve packages/auth/config.example.yaml
docker build --target auth -t platform-auth .    # from the repository root
bun test packages/auth
```

The platform's stacks run deploy/images/Dockerfile's `auth` image with
[`deploy/images/auth/config.ts`](../../deploy/images/auth/config.ts), which reads the environment. The
issuer draws no page of its own: the sign-in pages are the site's own, and the issuer sends
the browser to them. The Compose stack runs on SQLite, `bun run dev` on PostgreSQL.

The [SQL terminal example](../../examples/sql-terminal/README.md#follow-the-sign-in) runs
the issuer as a service of its own, with its own configuration, and is a small working
client of it: it follows the browser from the PKCE sign-in through the password page to
the code exchange.

## What the platform asks of an issuer

| The platform's                           | Asks for                                                                                                                   | Here                                                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Interface (`packages/ui`, openid-client) | Discovery, authorization code with PKCE as a public client, a signed token whose `email` names the role, CORS for the site | `/.well-known/openid-configuration`, `/auth`, `/token`, `web.allowedOrigins`    |
| The same interface, later                | A new token, without the person's connector being asked again                                                              | The refresh token grant, with a refresh token beside every token                |
| psql (libpq 18)                          | Device authorization, with no scope (the server's rule says `scope=""`)                                                    | `/device/code`, `/device`, the device-code grant; no scope means `openid email` |
| PostgreSQL (`pg_oidc_validator`)         | A JWT with a `kid`, published with `use`, `kid` and `kty`; `iss` equal to the issuer; a live `exp`; the `email` claim      | RS256 access and ID tokens, the key kept in storage, `/keys`                    |
| Compose stack                            | One container, SQLite, a local break-glass account from `AUTH_ADMIN_HASH`, the site's pages                                | `storage.type: sqlite3`, `staticPasswords` with `hashFromEnv`, `frontend.site`  |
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

### One process

What is in flight (sign-ins, codes, device codes) is held in memory, so **one process serves
an issuer**: a restart loses only the sign-ins under way, and tokens survive it, but two
processes behind one address would each hold half of the sign-ins and neither could finish
the other's. The counts of [failed sign-ins](#failed-sign-ins) are held in memory too, so two
processes would also halve what an attacker may guess. Run one issuer, and restart it with
the deployment rather than scaling it out. Where the issuer is a container behind an edge,
the edge must not load-balance across replicas of it.

### The refresh token

The token a person signs in with ends, as every token does. The refresh token that comes
with it renews it, so that a reader stays signed in while they work, and their connector is
not asked again for a token the database has already accepted.

It is good once: every use gives another one, and the old one is remembered as used. Presented
again a moment after its use — a renewal whose answer was lost on its way back, or a second
tab holding the token the first one just used — it is answered with a token of its own, and
the used one is forgotten so that it cannot be presented a third time. Presented again later,
it was copied: every token of that person for that client ends and the person signs in again.
The issuer keeps the hash of the token and nothing else, so a copy of its table is no use to
anyone, and the token is bound to the client it was given to.

It is also not asked about again: a renewal does not consult the person's connector, so
**taking a person out of their provider does not end their sign-in here** — it ends when the
refresh token does (`expiry.refreshTokens`, a week by default), or when an administrator ends
it with `identity.end_sessions(email)` (see [Storage](#storage)), or when the database refuses
the role. Bound the first with a shorter lifetime, and close the others deliberately: see
[revoking sign-in](../../docs/operations.md#revoking-sign-in).

## Configuration

YAML or JSON, or a TypeScript/JavaScript module whose default export is the configuration
(or a function that returns it), as [`deploy/images/auth/config.ts`](../../deploy/images/auth/config.ts) is.
See [`config.example.yaml`](config.example.yaml).

| Key                                   |                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issuer`                              | Required. Exactly what tokens carry as `iss`; a path prefixes every endpoint.                                                                                                                                                                                                                                                           |
| `storage`                             | `sqlite3` (`config.file`), `postgres` (`config.host`, a directory for a socket, `port`, `database`, `user`, `password`, `ssl.mode`, `ssl.caFile`), or `memory`.                                                                                                                                                                         |
| `web.http`, `web.allowedOrigins`      | Listen address; the exact browser origins allowed on discovery, keys, token, device code and the sign-in pages. `*`, and an origin with a path, are refused.                                                                                                                                                                            |
| `web.trustedProxies`                  | The addresses of the proxies in front, whose `X-Forwarded-For` is believed. Default: none, so the peer is the person.                                                                                                                                                                                                                   |
| `frontend`                            | `site` (required: where the client's own pages are), `path` (the sign-in page there, default `/sign-in/`), `extra` (values the pages are given). Any other key is reported and ignored.                                                                                                                                                 |
| `expiry`                              | `idTokens` (default 1h), `authRequests` (10m), `deviceRequests` (5m), `refreshTokens` (168h), as Go durations. A token is a login: it is renewed with a refresh token, so it need not be long.                                                                                                                                          |
| `staticClients`                       | `id`, `name`, `secret` or `public: true`, `redirectURIs`, `allowedConnectors`.                                                                                                                                                                                                                                                          |
| `connectors`                          | `type: oidc`, `id`, `name`, `config`: `issuer`, `clientID`, `clientSecret`, `redirectURI` (default `<issuer>/callback`), `scopes`, `insecureSkipEmailVerified`, `insecureAllowHttp` (required for a provider that is not on TLS), `userNameKey`, `claimMapping.email`, `claimMapping.preferred_username`. Any other setting is refused. |
| `enablePasswordDB`, `staticPasswords` | The `local` connector; `email`, `hash` or `hashFromEnv`, `username`, `userID`.                                                                                                                                                                                                                                                          |

`$NAME` and `${NAME}` in `storage` and `connectors` read the environment.
`oauth2.responseTypes` may only be `[code]`; `oauth2.skipApprovalScreen` is accepted, and
always true.

## Storage

The issuer makes these tables and writes only `signing_keys` and `refresh_tokens`. The other
three are read on every sign-in, so a row an administrator writes is used at once. In
PostgreSQL the lists are `text[]` and `config` is `jsonb`; in SQLite both are JSON text.
With PostgreSQL storage,
[`deploy/images/auth/manage.sql`](../../deploy/images/auth/manage.sql) puts views over the last three in an
`identity` schema, which the interface shows under Tables → Sign-in. What may write there is
`auth_admins`, and what it may write is who may sign in as whom: an account for any address,
or a provider that vouches for any address, is a token for the PostgreSQL role that address
names. `auth_admins` is every privilege the database grants, whatever the member's own role
is.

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

With PostgreSQL storage, the same file gives the members of `auth_admins` one thing to do
rather than manage: `identity.end_sessions(email)` deletes every refresh token of a person
and answers how many there were, which is how a sign-in is ended before its refresh token
would have expired. The tokens are kept by their hash alone, so there is nothing to show and
nothing to edit.

### What the storage holds in the clear

Three of these tables hold secrets in the clear, and what reads them should be considered:

- `signing_keys.jwk` is the **private** key that signs every token. Whoever can read the row
  can mint a token for any role the validator will accept. `manage.sql` grants it to nobody;
  keep it in a database that token logins cannot reach, as the file says, and treat a dump of
  it as a compromise of every role.
- `clients.secret` is a client's secret, and `connectors.config` holds the `clientSecret` of
  each upstream provider. Both are shown to the members of `auth_admins` through the
  `identity` views, and both are in a logical backup. Prefer providers that need no secret
  where one will do, and rotate a secret that has been in a backup or a support bundle.
- `passwords.hash` is a bcrypt hash, which is what a password should be kept as.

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
codes together), or 10 at one account from one address, the next attempt is answered with 429
and `Retry-After`, before the password is checked, until the oldest counted failure is 15
minutes old. A success does not clear the count. An account is counted with the address that
guessed at it, so no number of wrong guesses keeps a person out of their own account from
where they are — the break-glass one included; guessing from many addresses is bounded by
each address's own limit and by the cost of bcrypt. The counts are held in memory, so a
restart clears them.

What is in flight is bounded as well: the sign-ins, codes, device codes and pages the issuer
holds are capped, and at the cap a new one is refused rather than a live one forgotten, so a
flood of sign-ins nobody finishes cannot end the ones under way. Each address may ask the
endpoints that make something (`/auth`, `/token`, `/device`, `/device/code`, `/callback`) 600
times a minute; past that it is answered with 429.

The address is the peer's, unless the peer is one of `web.trustedProxies`: then it is the
right-most address in `X-Forwarded-For` that is not a trusted proxy, so an address a client
wrote there itself is never the one used. The platform's configuration trusts the loopback,
where its edge is.

## The pages

The issuer draws no page. It says which page is to be shown and what is on it, as a `Page`
([`src/pages/index.ts`](src/pages/index.ts)):

| Page          | What is on it                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `choose`      | `choices` (each `id`, `name`, `type`, `url`): the ways to sign in, when there is more than one |
| `password`    | `action`, `back`, `username`, `invalid`; the form sends `login` and `password` to `action`     |
| `device`      | `action`, `userCode`, `invalid`; the form sends `user_code` to `action`                        |
| `device-done` | `client`, the application's name                                                               |
| `error`       | `status`, `title` (the status's name), `message`                                               |

and every page gets `extra`, the configuration's `frontend.extra` as it is. The platform's
stacks set two: `site`, the site's address, and with the local break-glass account, `admin`,
the address the password form opens with.

**How a page is shown.** The browser is sent to the client's own sign-in page
(`frontend.site` and `frontend.path`: the site's address, and the path of the page on it),
with the handle of the interaction in the address's fragment, so that no server's log has
it. The page asks the issuer for the state of the page it is to draw
(`GET /interaction/{handle}`), draws it in its own look, and sends the answer back
(`POST /interaction/{handle}`). The state is the only thing the issuer says about a page,
and it is the only thing the client needs: every address in it is the issuer's own, in full,
because the page is drawn at the client's address and not at the issuer's.

The answer is JSON (`{ ok, redirect }`), and the client is sent where the issuer says: to the
application, with a code, when the password was right, or to another page of its own, when
the code of a device was right. A form that posts, without the script, is answered with a
redirect instead, so the same endpoints serve both.

**Whose answer it is.** A form posts from any site without a preflight, and CORS does not
stop it being sent, so an answer is taken only from the origin the pages are drawn at
(`frontend.site`): a post from another origin, or with none, is refused with 403 and the
page is left as it was. The handle in the fragment is what a page is addressed by; the
origin is what says the answer is that page's own.

**The pages of the platform** are the site's own: [`@platform/ui`](../ui/README.md#the-sign-in-pages)
builds them with the site, in the interface's components and the site's theme, into
`<site>/.dist/sign-in`, which the site serves at `/sign-in/`. The issuer names that address
in `frontend.site`, and the browser is sent there.

**What the issuer no longer does.** It serves no file of its own: no page, no script, no
style, no `robots.txt`. Everything it says about a page is said in JSON, and the page is
the client's.

## Tests

```bash
bun test packages/auth                                            # flows, pages, SQLite, configuration
AUTH_TEST_POSTGRES=/var/run/postgresql bun test packages/auth     # plus PostgreSQL over its socket
AUTH_TEST_VALIDATOR=1 bun test packages/auth/test/validator.test.ts  # PostgreSQL 18 + pg_oidc_validator, in Docker
```
