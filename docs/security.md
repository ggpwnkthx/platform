# Security boundary

PostgreSQL is the authority for authentication, authorization, and data integrity.
A published browser session uses the person's own database role for every statement,
including scripts entered on the SQL page. Controls in the interface guide the reader.
The browser and relay are both inside the credential path.

## Identity and transport

- The browser uses OAuth authorization code with PKCE against the configured issuer.
  It holds the token in memory, and keeps it in the browser's session storage, so that
  loading the page again does not end the sign-in. Session storage also carries redirect
  state and the PKCE verifier until the callback. A kept sign-in is used only for the
  issuer and the client it was issued to, and only until the token expires: the issuer
  gives a refresh token with it, which renews it, and the sign-in goes on. The refresh
  token is good once: one presented again a moment after its use — a lost answer, or a
  second tab — is answered again, and one presented later ends every token of that person,
  and the reader signs in again.
- A renewal does not ask the person's identity provider again. Removing a person from their
  provider therefore does not end their sign-in: it ends when the refresh token does, when
  an administrator ends it, or when the database refuses their role. See
  [revoking sign-in](operations.md#revoking-sign-in) for closing it deliberately.
- The issuer is one process: what is in flight (sign-ins, codes, device codes) and the
  counts of failed sign-ins are held in its memory, so it is not scaled out behind a load
  balancer.
- The relay accepts binary WebSockets on `/pg` over TLS from exact configured HTTPS
  origins. It validates startup fields, restricts sessions to the configured database,
  can restrict requested roles, and enforces address, role, total-session, and lifetime
  limits.
- The answer to one of the issuer's sign-in pages is taken only from the origin those pages
  are drawn at (`frontend.site`). A form posts from any site without a preflight, so the
  origin is what says the answer is the page's own. The issuer's browser allowlist names
  exact origins, and `*` is refused when the configuration is read.
- Where the relay runs behind an edge that terminates TLS (`RELAY_TLS=off`), the edge is
  inside the credential path too: the person's access token and their SQL cross from the edge
  to the relay in the clear, and the relay's listener has to be reached only through that
  edge, over a network the deployment trusts. The refresh token never reaches the relay, and
  the relay's own connection to PostgreSQL stays verified TLS. See
  [operations](operations.md#run-the-relay-behind-a-terminating-edge).
- The relay negotiates direct TLS to PostgreSQL, with the PostgreSQL ALPN where the
  upstream speaks it, and verifies the upstream certificate. It handles the OAuth exchange
  and forwards the bearer to PostgreSQL, which checks it against the requested role with
  its configured validator. Where the upstream is a managed server that asks for a password
  instead, the relay carries that exchange and reads nothing of it, and the server checks
  the token with its own identity service.
- Give the issuer and its connectors authority only over identities you trust. Keep
  privileged roles out of browser access. Use a private administrative connection and,
  where appropriate, an explicit relay role allowlist.
- The sign-in pages are drawn at the site's own origin, so a password is typed into the
  site's page and sent to the issuer from there: the site's origin, and everything it
  serves, is inside the credential path. A deployment that would not trust its static
  hosting with a password should leave the issuer's own accounts off (`enablePasswordDB`)
  and sign in through an upstream provider, which asks in its own page.

## Browser policy

Published builds emit a Content Security Policy with same-origin scripts, styles,
fonts, and images. Connections are restricted to the configured issuer and relay plus
the site's own origin. The hosting layer must serve the generated headers. HSTS,
framing protection, and other response headers are generated with the policy.

## Row history

For a versioned table, an update or delete captures the prior row through an elevated
trigger in the same transaction. The trigger records the authenticated session role,
the end of the version, and the kind of change. Inserts initialize the live row and
its stamps. `TRUNCATE` is refused while the versioning triggers are in force.

Ordinary clients read history through `platform.row_versions`. It shows versions of
rows they can read today, including the privilege to read the row's `id`. Readers
with the effective privileges of the table's owner also see deleted rows' history.
Historical data is projected to currently readable columns by name. Dropped tables
no longer appear in the view. Kept row values are useful for inspection and restoration.
Operational audit logs for authentication, DDL, and other activity belong to the
database and hosting environment.

## Administrative boundary

Restrict database ownership, schema administration, `BYPASSRLS`, and access to the
reserved `platform_core` role. Owners and administrators control policies, triggers,
and other parts of the database that ordinary role privileges rely on.

The installer creates policy and versioning machinery. Operators can install the
optional DDL guard to protect row-security settings and versioning triggers on
versioned tables. The guard allows trusted administrators to manage the database.
See [database checks and recovery](operations.md#database-checks-and-recovery).

Where the issuer's storage is this database and [`deploy/images/auth/manage.sql`](../deploy/images/auth/manage.sql)
is applied, a member of `auth_admins` can make an account for any address and sign in as
the role that address names, and can add a provider that vouches for any address.
`auth_admins` is therefore every privilege the database grants, whatever the member's own
role is: give it only to those who may already read everything.

## Browser development mode

Development mode runs PostgreSQL and the example data inside the browser. Its role
chooser and SQL console are for local development and testing. The person running
the browser controls the embedded database, so use disposable data in this mode.
Production builds exclude PGlite and its development role chooser.
