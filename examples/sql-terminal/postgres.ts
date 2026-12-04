/**
 * The example's scaffolding, and no part of either package: a PostgreSQL that trusts the
 * issuer, and the certificate every listener of the example serves. A deployment has both
 * already. Here they are made for one run, and removed when the process ends.
 */
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'
import { database, issuer, postgresPort, role } from './config.ts'

const engine = process.env.PLATFORM_CONTAINER ?? (Bun.which('podman') ? 'podman' : 'docker')
const deploy = join(import.meta.dirname, '../../deploy')
/** PostgreSQL 18 with pg_oidc_validator, which checks the issuer's tokens (deploy/postgres). */
const image = 'platform-postgres:local'
const container = `platform-sql-terminal-${postgresPort}`

/** Starts PostgreSQL in a container. The answer is the certificate, its key and its CA. */
export async function startPostgres() {
  // Ctrl+C ends the process, and so does a failure. What is made here goes on the way out.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(signal, () => process.exit())
  const work = mkdtempSync(join(tmpdir(), 'platform-sql-terminal-'))
  const remove = () => Bun.spawnSync([engine, 'rm', '--force', '--volumes', container])
  process.on('exit', () => {
    remove()
    rmSync(work, { recursive: true, force: true })
  })

  // The image is built once. Remove it to have a change to deploy/postgres built.
  if ((await $`${engine} image inspect ${image}`.quiet().nothrow()).exitCode)
    await $`${engine} build --tag ${image} ${deploy}/postgres`

  // A private CA, and one certificate for localhost that the page, the relay and PostgreSQL
  // all serve. The image's OpenSSL makes them, so the host needs none.
  cpSync(join(deploy, 'compose/certs.sh'), join(work, 'certs.sh'))
  await $`${engine} run --rm --entrypoint sh --volume ${work}:/work:Z \
    ${image} /work/certs.sh /work/certs`.quiet()

  // PostgreSQL is told the one issuer whose tokens are logins. It fetches that issuer's keys
  // itself, from the URL the browser signs in at, so it shares the host's network.
  remove()
  await $`${engine} run --detach --name ${container} --network host \
    --volume ${work}/certs:/certs:ro,Z \
    --env PGPORT=${postgresPort} --env POSTGRES_DB=${database} \
    --env PLATFORM_OIDC_ISSUER=${issuer} --env PLATFORM_OIDC_CA=/certs/ca.crt \
    --env PLATFORM_TLS_CERT=/certs/server.crt --env PLATFORM_TLS_KEY=/certs/server.key \
    ${image} postgres -c listen_addresses=127.0.0.1`.quiet()
  // The image makes the cluster on its socket first. Wait for the listener the relay reaches.
  const listening = 'until pg_isready --quiet --host 127.0.0.1; do sleep 0.5; done'
  if ((await $`${engine} exec ${container} timeout 60 sh -c ${listening}`.nothrow()).exitCode) {
    await $`${engine} logs ${container}`.nothrow()
    throw new Error('PostgreSQL did not start. Its log is above.')
  }
  // The person's role, named as their token's email names them. It may log in, and it has
  // no password: only a token opens it.
  await $`${engine} exec ${container} psql --username postgres \
    --command ${`CREATE ROLE "${role}" LOGIN`}`.quiet()

  const certs = join(work, 'certs')
  return {
    ca: join(certs, 'ca.crt'),
    cert: join(certs, 'server.crt'),
    key: join(certs, 'server.key'),
  }
}
