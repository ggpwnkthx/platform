# Security

Platform's premise is that PostgreSQL is the authority: a person signs in as their own role,
and PostgreSQL decides every read and write. A vulnerability is therefore anything that lets
a caller be, see or change what their role may not — whatever the interface shows.

Some things that look like faults are the design, and are written down so they are not
reported as surprises:

- The browser holds the token that is its login, and the relay carries it to PostgreSQL.
  Both are inside the credential path on purpose.
- The sign-in pages are drawn at the site's own origin, so a password is typed into the
  site's page. See [the security boundary](docs/security.md#identity-and-transport).
- Development mode runs PostgreSQL inside the page, and its role chooser is not a sign-in.
  See [browser development mode](docs/security.md#browser-development-mode).
- `auth_admins` may sign in as any role, and the issuer's `signing_keys` table is the key to
  every role. See [the administrative boundary](docs/security.md#administrative-boundary).

## Reporting

Report a vulnerability privately to the maintainer rather than in a public issue, and include
the commit, what a caller could do that they should not, and how to reproduce it. Please do
not test against a deployment that is not yours.

Expect an acknowledgement, a fix or a decision on the report, and a note in the release that
carries the fix. A report that turns out to be one of the designs above will be answered with
where it is written down.
