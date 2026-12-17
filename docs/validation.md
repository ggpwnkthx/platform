# Validation

Run the checks from the repository root with Bun 1.4.3 or newer and dependencies
installed using `bun install --frozen-lockfile`.

| Command                  | Coverage                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `bun run build`          | Campaigns production build and generated site configuration.                                                                |
| `bun run typecheck`      | TypeScript across packages, examples, and browser tests.                                                                    |
| `bun run lint`           | Application code, tests, and the interface's custom lint rules.                                                             |
| `bun run format:check`   | Formatting of the code and the documentation, as `bun run format` writes it.                                                |
| `bun run lines`          | Source line counts by package, SQL, example, and tests.                                                                     |
| `bun test`               | SQL generation, role and row policies, row history, the example's constraints, the example's own tests, and relay behavior. |
| `bun run test:e2e`       | Development site workflows and the published site's content security policy and bundle contents.                            |
| `bun run manual:capture` | Rewrites the manual's images. Not a check: it is run by hand when a page's look changes, and CI does not run it.            |

`bun run check` runs the build, typecheck, repository-wide lint, formatting check, line counts,
and Bun tests. CI also builds and starts the Compose stack, signs in through the
platform's issuer and the relay, and checks the database guard and a logical dump and restore;
it runs the issuer's tokens against PostgreSQL 18 with `pg_oidc_validator` in Docker; it runs
the [authorization suite](../examples/campaigns/test/authorization/REVIEW.md) against a
PostgreSQL 18 of its own; and it checks the locked dependencies for known vulnerabilities.

## Test prerequisites

- The relay's local TLS tests use `openssl` from `PATH` to generate test certificates. Where
  it is not there, or cannot make one, those tests are skipped and the others still run; set
  `RELAY_TESTS_REQUIRE_TLS=1` to fail instead, which the `Check` workflow does.
- For browser tests, install Playwright Chromium with
  `bunx playwright install chromium`, or set `PLATFORM_CHROME` to an installed
  Chromium-compatible browser executable. Playwright starts the development
  and production test servers.
- The live integration test connects to an already running relay and PostgreSQL 18
  server. Set `TEST_RELAY_URL` to the WSS endpoint, `TEST_ORIGIN` to an allowed origin,
  and `PGDATABASE` to the database name. Supply a valid token and its role via
  `TEST_TOKEN` and `TEST_ROLE`, plus a different role in `TEST_OTHER_ROLE`. Set
  `TEST_RELAY_CA` to trust a private CA. The [test](../packages/relay/test/live.test.ts)
  is skipped if `TEST_RELAY_URL` is unset.
- The issuer's tests ([`packages/auth/test`](../packages/auth/test)) run in memory and
  SQLite. Set `AUTH_TEST_POSTGRES` to a PostgreSQL socket directory or host it may create
  tables on to test its PostgreSQL storage as well, and `AUTH_TEST_VALIDATOR=1` (with
  Docker) to sign in to PostgreSQL 18 with `pg_oidc_validator` using its tokens.
- The authorization suite runs in a container of its own, with Podman or, with
  `ENGINE=docker`, Docker: `bash examples/campaigns/test/authorization/run.sh`. It needs
  no network, and it fails where any of its assertions does.

## What these checks exercise

The tests that read the Campaigns data live in the example's own directory,
`examples/campaigns/test`, and install the platform and Campaigns into PGlite. They
check tenant isolation, column permissions, database constraints, row history
visibility, and staged changes. The authorization suite asks the same questions of a
real PostgreSQL 18 over the interface's own pool, for every login at once. Browser tests
exercise everyday data and modeling actions, sample accessibility checks, and the
generated policy. Relay tests exercise the
TLS WebSocket path, the plain path behind an edge that terminates TLS, and a simulated
PostgreSQL upstream, including OAuth exchange and session limits. The live test covers integration with a real server validator.
Verify production DNS, TLS, issuer settings, and hosting headers in the target
environment.
