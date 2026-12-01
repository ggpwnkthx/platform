# Security boundary

PostgreSQL owns authentication and authorization. Dex vouches for who a person is; PostgreSQL 18
verifies Dex's token on every connection and decides everything else. The transport is the
page and the relay: the page speaks PostgreSQL's protocol with the reader's own token, and the
relay forwards its bytes. Neither is a policy authority, and a bug in a statement the page
builds cannot make PostgreSQL grant a normal user another role's rights. This does not make a
compromised transport harmless: whoever controls the web server, the relay or the network
between the relay and PostgreSQL can read tokens in flight and act with any connected user's
privileges until those tokens expire. Protect the web host, its TLS termination, the relay's
network and the browser assets accordingly.

## Controls exercised by the integration tests

| Boundary                | Enforcement                                                                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity                | PostgreSQL verifies each connection's token (signature, issuer, expiry) and logs in the LOGIN role its email claim names                                                                                |
| One way in              | Network logins are by token; a role password is not a login; forged, expired and foreign tokens fail                                                                                                    |
| Revocation              | Native REVOKE and NOLOGIN; no application token cache                                                                                                                                                   |
| Impersonation           | PostgreSQL checks SET ROLE and SET SESSION AUTHORIZATION                                                                                                                                                |
| Schema                  | Native schema USAGE/CREATE, ownership and object grants                                                                                                                                                 |
| Columns                 | Column ACLs apply to projection, predicates, sort and writes                                                                                                                                            |
| Rows                    | Native RLS USING and WITH CHECK, based on session_user                                                                                                                                                  |
| Validation              | PostgreSQL types and CHECK/NOT NULL/UNIQUE/FK constraints                                                                                                                                               |
| Write-only clients      | Writes return counts rather than RETURNING *                                                                                                                                                            |
| Versions                | A trigger keeps the version every UPDATE or DELETE ends, from the interface or any client, in the same transaction; PostgreSQL's temporal key (`WITHOUT OVERLAPS`) keeps a row's versions apart in time |
| Version confidentiality | A version is read by whoever may read its row now (the table's own row security, asked as the reader) and by the table's owners, and only in the columns the reader may SELECT                          |
| Version integrity       | Normal users cannot write, change or delete versions, or TRUNCATE a table that keeps them                                                                                                               |
| Owner restraint         | The guard refuses ordinary roles whatever turns a table out of row security or lets writes pass by its history                                                                                          |
| SQL construction        | Quoted identifiers; bound data values; escaped DDL literals                                                                                                                                             |
| Protocol                | The page's wire client logs in by OAUTHBEARER and runs one bound statement per query, directly and through the relay                                                                                    |
| State leakage           | One authenticated login per page; the reader's own statements run on a login of their own                                                                                                               |

The only SECURITY DEFINER helper that acts on the database, `platform.keep_version()`, appends
the version a write ended, from the trigger's own OLD and NEW, to platform.versions. Its owner
is platform_core, with no login or role-administration privileges. (The guard's helpers are a
second pair: they are owned by the cluster superuser who installed the guard, they answer only
about the caller, and they act on nothing.) The versions are read through one view of the same
owner, platform.row_versions. It passes a version to a reader who owns its table, or who may
read its row now: `platform.sees_row` asks the table itself, as the reader, so the table's own
row security decides. It cuts each version down to the columns the reader holds SELECT on in
that table (`platform.readable_row`). The rows of platform.versions itself are granted to
nobody.

PostgreSQL has no system time (its manual says so, and suggests triggers), so the trigger is
the platform's own. What holds the history together is PostgreSQL's: the key
`(relation, id, period WITHOUT OVERLAPS)` refuses two versions of one row that claim the same
moment, and an empty one. The stamp moves `updated_at` forward on every write, so a version
always lasts some time. A write that would break that, for example with the stamp trigger
disabled, is refused rather than recorded wrong.

A version is read under the rights of today, not of the day it was written. A row moved to
another tenant shows its whole history to the new tenant, and none to the old one. A removed
row's versions are its table owners' alone. Public execution is revoked on the functions that act; the read-only helpers
that answer questions about the caller may be executed by anyone who may connect, and each
answers about the caller alone. Neither application settings nor a user-supplied actor become
identity inputs. Actor names and role OIDs are recorded; PostgreSQL role renaming does not
rewrite historical labels.

## Boundaries that remain administrative

Superusers, BYPASSRLS roles and object owners are trusted administrators, as in native
PostgreSQL. Table owners can alter policies, disable/drop triggers, replace tables and change
ownership. A table's owners read every version of it, removed rows' too. A column withheld
from a reader in a table is withheld in its versions too, and the versions of a table that has
been dropped, or of a column that has been dropped or renamed, show nothing of it to anyone but
an operator reading platform.versions itself. The versions are append-only for ordinary roles,
not tamper-proof against database owners, platform_core members or superusers. RLS is not a substitute for withholding table ownership.

Raw SQL executes with the caller's native authority. There is no SQL sandbox or allowlist.
Users can perform expensive queries or use any database functions they are authorized to
call; PostgreSQL timeouts are defaults, not an unchangeable resource sandbox. Restrict native
extension/function grants, connection limits and infrastructure resources as appropriate.

Versions are kept for UPDATE and DELETE; an INSERT is the row's first version, stamped with
who made it and when. TRUNCATE is refused on a table that keeps versions, because no row
trigger would see the rows it ends. SELECT, failed attempts, DDL/DCL and authentication events
are not versions. The platform's
PostgreSQL image writes connections and DDL/DCL statements to the server's log
(`log_connections`, `log_statement=ddl`); that log is the server's, and whoever administers
the server can change what it holds. Use pgAudit and an external protected log destination
when more of those events or tamper-resistant retention are required. A table made through
the platform keeps versions from its first row; one made by hand starts when its owner runs
`platform.keep_versions('schema.table')` (the Model page offers it), which needs a unique uuid
`id`. The project does not install a superuser event trigger to intercept all DDL.
`psql -f deploy/sql/doctor.sql` names the tables that keep no versions and the tables owned by
a person rather than a group. (The deployment files were outside the 0.5.0 rebuild: the guard
and the doctor must be taught the new trigger names, `platform_versions` and
`platform_versions_truncate`, before they are used with it.)

A table owner may, by PostgreSQL's own rules, turn a table out of row security, and
drop, disable or rewrite the triggers that write its history. The guard
(`deploy/sql/guard.sql`, installed by the local stack as it installs itself) refuses that to
every role but a superuser and the operators (the members of `platform_core` and
`platform_admins`). It is a pair of event triggers that read the catalogs before and after
each DDL command, not the statement's text, so a comment inside the statement, dynamic SQL in
a DO block, a renamed trigger, `DISABLE TRIGGER ALL` and `CREATE OR REPLACE TRIGGER` are all
the same to it. It also refuses a rule on a table and a child table of one: both let
writes pass by the history. A table dropped whole is its owner's to drop; its versions stay,
for an operator to read. Everything else an owner may do — a column, a policy, a comment — is
theirs, and stays theirs. An owner can still add a BEFORE trigger that runs after the stamp
trigger and overwrites `created_by` or `updated_by`; the version it ends still names, in
`ended_by`, the role that wrote it.

PostgreSQL metadata normally exposes role and policy names/expressions to connected users.
The platform does not publish the role graph through its own functions:
`platform.visible_roles()` and `platform.visible_memberships()` return the roles and memberships
the caller may use, and the interface reads roles through them alone, so an ordinary session in
the interface is never shown who belongs to which group. Where it must know whether a name in
an ACL or a policy is still a role, it asks PostgreSQL for the role (`to_regrole`) and reads no
catalog, and the view of the versions does the same, so the interface keeps working once the
catalogs are hidden. The raw catalogs are PostgreSQL's,
and hiding them from psql is a separate, deliberate step: `deploy/sql/harden.sql`,
run as the cluster superuser; the local stack takes it as it installs itself, and `doctor`
says when it has not been taken. It revokes the public read of `pg_auth_members`, `pg_roles`,
`pg_user` and `pg_group`; operators keep them through `platform_admins` and `platform_core`. Policy names and
expressions stay visible, as PostgreSQL publishes them, and so do schema and table names:
hiding the object catalogs is a separate and much wider change that breaks psql's `\d`,
`pg_dump` and most administration tools. RLS also has PostgreSQL's usual unique/FK constraint
side channels.

A foreign key is one of those side channels, and it is worth naming plainly: PostgreSQL
checks a key with the rights of the table that owns the constraint, and the check is not
subject to the reader's row policies. A reader who may write a column that points at another
table can therefore learn whether a row they may not read exists — the write is accepted
for a row that is there and refused for one that is not — and a table whose rows are
hidden by a policy is still a table whose rows may be found out this way. Where that
matters, keep the right to write the pointing column away from the readers who may not read
the pointed-at table, or hold the target in a schema the reader cannot use.

A site folder is code, not data. Its SQL files are run as they are, beside the server, by the
server's own superuser, so they carry the server's authority. Its `extensions.tsx` and its
`vite.config.ts` are part of the build, and what they register runs in every reader's
browser. Take a folder from a source you would run code from.

## Sign-in and its limits

Dex is the single issuer PostgreSQL trusts, so Dex and everything behind it are part of the
trust boundary:

- A token is a bearer credential. Whoever holds one is that person until it expires (one hour
  as shipped). Removing someone upstream stops new tokens, not ones already issued: use NOLOGIN
  to lock a person out at once (`ALTER ROLE … NOLOGIN`; `pg_terminate_backend` ends the sessions they
  hold). There is no token revocation list.
- The validator, pg_oidc_validator, checks signature, issuer and expiry. It does not check the
  audience, so a token Dex issues to any of its clients is accepted. Run a Dex for Platform
  alone and register no other clients with it.
- The role is chosen by the token's email claim. Every connector can assert any address it
  likes; a careless or hostile upstream provider can therefore log in as any role, including
  an administrator. Add only providers you would trust with that, and keep email verification
  on.
- One account in Dex may carry a password, and it is the break-glass administrator: the one
  that gets in when the identity providers do not. The local stack keeps exactly that one
  (`DEX_LOCAL_ADMIN`), and every other account comes from a connector. A deployment on a name
  of its own has no password account at all, unless its operator says `DEX_LOCAL_ADMIN=1`:
  a password database with more than one account is a second, weaker sign-in system sitting
  beside the real one: it never rotates with the provider, and it is the one an attacker tries
  first. Keep the break-glass password out of the hands of ordinary use, change it when it has
  been used, and leave it alone otherwise.
- No login has a password, the administrator's included. The administrator is the role the
  server names in PLATFORM_ADMIN, a superuser who signs in with a token like anyone else: so
  whoever can make Dex issue a token for that address administers the server. From the relay's
  network (PLATFORM_TOKEN_ONLY_FROM) that login is refused outright, so a token that names it
  is not a way in through the interface. Name the operators' networks (PLATFORM_ADMIN_FROM)
  and it is refused from everywhere else as well: without that, a token for the administrator
  is good from any network that reaches PostgreSQL and is not listed. The server's own superuser (`postgres`) has no login
  over the network at all.
- An administrator that is reached from anywhere need not be reachable all the time. Locked
  (`lock`), no token logs it in, whoever issued it and wherever it comes from; it is unlocked
  from beside the server, through the socket, for as long as it is needed
  (psql in the server's own container). A superuser's login is a superuser's to change, so nothing over the network
  gives it back.
- The one way in without a token is the server's own socket, inside its container: it makes
  the cluster, and it is what remains when Dex is unavailable. It needs a shell beside the
  server, which is the host's trust and not a credential. Guard that access as you would have
  guarded a password.
- Tokens are verified by PostgreSQL, not by the page. The page decodes a token only to learn
  which role to ask for and when it expires; a forged claim gets as far as PostgreSQL and fails
  there.
- If PostgreSQL cannot reach Dex's keys, token logins fail closed.

## Credentials and network

Use only the authentication rules in [operations](operations.md): tokens for the network and
nothing else, never a password and never trust, and from the relay's network no
administrator. `deploy/sql/doctor.sql` reports any network rule that admits a login without a token. Require
HTTPS for the interface and for Dex, and expose the interface only through an HTTPS reverse
proxy or ingress; PUBLIC_URL itself does not enable an HTTPS listener. Do not log WebSocket
payloads or proxy request bodies: the `/pg` stream carries tokens, statements and rows.

The relay connects to PostgreSQL in TLS, always: it opens that connection in TLS from its
first byte, with the protocol's own ALPN, and checks PostgreSQL's certificate against the
authority it is given in PGSSLROOTCERT. There is no way to turn that off, because the token
the relay carries is the only way in, and it travels on that connection. The relay does not
start without a certificate of its own, and PostgreSQL's rules must say `hostssl`, so that a
token is refused when it is sent in the clear.
The
browser cannot negotiate PostgreSQL's TLS inside the stream, so DATABASE_SSL does not apply to
the interface's connections: the relay's own certificate does. CLI connections are unaffected
and still require verified PostgreSQL TLS in
production. `doctor` says when the server's TLS is off, and when a rule takes a token with or
without it (`host`, where `hostssl` would refuse one sent in the clear).

The interface signs in with the authorization code flow and PKCE, as a public client: it has no
client secret. It keeps the token only in JavaScript memory and hands it to PostgreSQL inside
the login. It uses no localStorage or cookies; sessionStorage holds the PKCE verifier across
the redirect to Dex and is cleared when the page returns. XSS or a compromised page can still
read the in-memory token. Reloading or signing out discards it. JavaScript strings cannot be
reliably zeroed from process memory.

The pages are static files generated at build time and published to a CDN, sent with a
content security policy that allows only the site's own scripts, styles, fonts and images, and
connections to the site's own origin, the relay's origin and the issuer's: `frame-ancestors
'none'`, `base-uri 'none'`,
`form-action 'self'`, with nosniff, no-referrer and, on https, HSTS. There is no inline script
and no server-side rendering of interface state, so the only code the browser executes is the
bundled application. The interface sets its own faces from fonts bundled into the build, so it
asks no third party for anything at runtime.

A WebSocket from any Origin but the site's own is refused with 403, so another site's page
cannot open a database session through a visitor's browser. The relay refuses to start at all
without that list, and every origin in it is an exact https origin: an unchecked origin is a
decision, and it is said out loud. A CORS policy does
not do it, because a WebSocket handshake is not subject to one. What an unchecked origin gives
another site is small: the token lives in the page's memory and not in a cookie, so a session
opened from elsewhere has nothing to log in with. Each open WebSocket is one database
session, and the relay counts them: RELAY_PER_IP and RELAY_PER_ROLE
say how many one address, and one role, may hold at once. A session has no PostgreSQL
connection until it has sent a startup packet, and one that opens with anything else (a
request for TLS inside the stream, a cancel) is refused. Behind an edge the address the relay
sees is the edge's, so how many sessions an address may hold open is also capped by the edge
in front of the relay (20 in the shipped Traefik and ingress files), how many a role may hold
by the role's CONNECTION LIMIT in PostgreSQL, and a login that stalls is closed by PostgreSQL's
`authentication_timeout`. A relay exposed with no edge in front of it relies on the relay's own
cap: set RELAY_PER_IP, and `max_connections` is then the last ceiling.
Each login asks for the site's `statementTimeoutMs` as `statement_timeout`, which is said
after the login is open, because the startup packet admits only the few fields PostgreSQL's
own protocol names, and a timeout is not one of them. A reader may change
it on their own session: PostgreSQL lets every role set it, so an
`ALTER ROLE ... SET` is a default too, and not a ceiling. What a reader cannot change is how
many sessions their role holds: a role's CONNECTION LIMIT (`ALTER ROLE … CONNECTION LIMIT`)
is PostgreSQL's own count, across every relay. See [interface](interface.md) for the whole
browser surface.

The relay holds no database credentials and no OAuth client secret, and it does not talk to
Dex: the page does, from the browser. The deployment CLI holds one secret, the break-glass
administrator's password in `.env`, and gives Dex its hash alone.

## The fifth rebuild

0.5.0 rebuilt the interface on packages (Mantine, React JSON Schema Form, react-data-grid,
CodeMirror, React Flow) and kept the relay whole. What changed at the boundary:

- **The policy is unchanged**: `script-src 'self'` and `style-src 'self'`, no `'unsafe-inline'`.
  The browser checks fail on any violation. The one let pass is Chrome's own editing inside
  CodeMirror's shadow root, which the policy blocks.
- **No code is compiled in the page**: the JSON Schema validator (`new Function`) is aliased
  out of the bundle; forms are checked by PostgreSQL.
- **The SQL page sends the reader's own script by the simple protocol**, so PostgreSQL splits
  it. Every statement the platform writes itself is still one prepared statement with bound
  values. The reader's script runs with the reader's own rights, as it always did.
- **A link the reader may not write is locked in the form and left out of the statements**,
  and PostgreSQL would refuse it in any case.

## The fourth remake's security pass

The interface was rebuilt on its own kit and its own SQL. This is what was checked, and what
the checks found.

| What                            | How it was checked                                                                                                                                                                                  | What came of it                                                                                                                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The guard's refusals            | The deployment CLI's own tests, against a real PostgreSQL: row security off by any wording, the history triggers by any name, a trigger replaced in place, DDL nested inside the command it watches | Nothing changed. The guard still refuses an ordinary owner what it refused before, and the operators are still free                                                                                  |
| The return address of a sign-in | The address the reader was on is held in the _hash_, and the hash is put back after the issuer answers. There is no query parameter that names a place to go                                        | Nothing changed. A page cannot be sent to another site by a link, because the address it is given is a hash of this document                                                                         |
| The published bundle            | The built assets were searched for `eval(`, `new Function` and the in-page PostgreSQL                                                                                                               | Nothing. The published bundle has no `eval` and no `new Function`, and carries no PostgreSQL: the dev mode's is WebAssembly, and it is never in a published build                                    |
| The Content-Security-Policy     | The headers the published site is served with                                                                                                                                                       | `script-src 'self'` and `style-src 'self'`: no `'unsafe-inline'`, no `'unsafe-eval'`. The dev mode adds `'wasm-unsafe-eval'` for the WebAssembly PostgreSQL, and the published site does not have it |
| The token                       | The interface's own test: no `localStorage`, no cookie, and a store of memory                                                                                                                       | Nothing changed. The token lives in the page's memory, and a reload starts signed out                                                                                                                |
| What the reader may see         | The browser suite, as the administrator, as alice and as bob                                                                                                                                        | One fault was found and fixed: a sign-out and a sign-in left the previous reader's rows in the cache, so alice was shown the rows of bob. The session's age is now the age of the reader's rights    |

The statement-first rule holds for every write: what is shown is what runs, in one
transaction, as the reader. A write that changes no row — a row that is gone, or held by a
policy — is a refusal and is said as one.
