/**
 * The token, as PostgreSQL 18 sees it: a real server with Percona's pg_oidc_validator (the
 * validator the platform's image builds), its pg_hba.conf as the platform writes it, and a
 * login over the wire with SASL OAUTHBEARER, as the platform's relay and libpq present it.
 *
 *   AUTH_TEST_VALIDATOR=1 bun test test/validator.test.ts
 *
 * Needs Docker and docker.io/percona/percona-distribution-postgresql:18.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { connect } from 'node:net'
import * as oidc from 'openid-client'
import { loadSigner } from '../src/keys.ts'
import { action, HASH, PASSWORD, passwordSignIn, post, start, visit } from './helpers.ts'

const image = 'docker.io/percona/percona-distribution-postgresql:18'
const port = 55432
const container = `auth-validator-${process.pid}`
const docker = (...args: string[]) =>
  Bun.spawnSync(['docker', ...args], { stderr: 'pipe', stdout: 'pipe' })

/** Startup, OAUTHBEARER with the token, and SELECT current_user: the role, or the server's refusal. */
function login(role: string, token: string): Promise<{ role?: string; error?: string }> {
  return new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1')
    const message = (type: string, body: Buffer) => {
      const head = Buffer.alloc(5)
      head.write(type, 0)
      head.writeInt32BE(body.length + 4, 1)
      socket.write(Buffer.concat([head, body]))
    }
    const startup = Buffer.from(`\0\0\0\0\0\x03\0\0user\0${role}\0database\0postgres\0\0`, 'latin1')
    startup.writeInt32BE(startup.length, 0)
    socket.write(startup)
    let buffer = Buffer.alloc(0)
    let ready = 0
    let found: string | undefined
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk])
      while (buffer.length >= 5 && buffer.length >= buffer.readInt32BE(1) + 1) {
        const type = String.fromCharCode(buffer[0]!)
        const body = buffer.subarray(5, buffer.readInt32BE(1) + 1)
        buffer = buffer.subarray(buffer.readInt32BE(1) + 1)
        if (type === 'R') {
          const code = body.readInt32BE(0)
          if (code === 10) {
            const data = Buffer.from(`n,,\x01auth=Bearer ${token}\x01\x01`)
            const length = Buffer.alloc(4)
            length.writeInt32BE(data.length)
            message('p', Buffer.concat([Buffer.from('OAUTHBEARER\0'), length, data]))
          } else if (code === 11) message('p', Buffer.from('\x01'))
        } else if (type === 'E') {
          const fields = body.toString().split('\0')
          resolve({ error: fields.find((f) => f.startsWith('M'))?.slice(1) })
          socket.destroy()
        } else if (type === 'D') {
          found = body.subarray(6, 6 + body.readInt32BE(2)).toString()
        } else if (type === 'Z') {
          if (ready++ === 0) message('Q', Buffer.from('SELECT current_user\0'))
          else {
            resolve({ role: found })
            socket.end()
          }
        }
      }
    })
    socket.on('error', (error) => resolve({ error: error.message }))
  })
}

describe.if(process.env.AUTH_TEST_VALIDATOR === '1')('PostgreSQL 18 with pg_oidc_validator', () => {
  let idp: Awaited<ReturnType<typeof start>>
  let other: Awaited<ReturnType<typeof start>>

  beforeAll(async () => {
    idp = await start({
      staticPasswords: [
        { email: 'admin@example.test', hash: HASH, username: 'admin', userID: 'u-admin' },
        { email: 'alice@example.com', hash: HASH, username: 'alice', userID: 'u-alice' },
      ],
    })
    other = await start()
    // The rules deploy/postgres/entrypoint.sh writes: a token from the one issuer, scope="".
    const script = `set -e
      export PATH=/usr/pgsql-18/bin:$PATH
      initdb -D /tmp/data -U postgres --auth=trust >/dev/null
      printf 'local all all trust\\nhost all all 127.0.0.1/32 oauth issuer="%s" scope=""\\n' "$ISSUER" > /tmp/data/pg_hba.conf
      exec postgres -D /tmp/data -c port=${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp \\
        -c oauth_validator_libraries=pg_oidc_validator -c pg_oidc_validator.authn_field=email \\
        -c logging_collector=off -c log_connections=on`
    docker('rm', '-f', container)
    const run = docker(
      'run',
      '-d',
      '--rm',
      '--name',
      container,
      '--network',
      'host',
      '-e',
      `ISSUER=${idp.issuer}`,
      '--entrypoint',
      'bash',
      image,
      '-c',
      script
    )
    if (run.exitCode !== 0) throw new Error(`docker run failed: ${run.stderr}`)
    for (let i = 0; i < 60; i++) {
      if (
        docker('exec', container, '/usr/pgsql-18/bin/pg_isready', '-h', '/tmp', '-p', `${port}`)
          .exitCode === 0
      )
        break
      await Bun.sleep(500)
    }
    const roles = docker(
      'exec',
      container,
      '/usr/pgsql-18/bin/psql',
      '-h',
      '/tmp',
      '-p',
      `${port}`,
      '-U',
      'postgres',
      '-c',
      'CREATE ROLE "admin@example.test" LOGIN; CREATE ROLE "alice@example.com" LOGIN'
    )
    if (roles.exitCode !== 0) throw new Error(`${roles.stderr}`)
  }, 60_000)

  afterAll(() => {
    if (process.env.AUTH_TEST_VALIDATOR_LOGS) console.log(`${docker('logs', container).stderr}`)
    docker('rm', '-f', container)
    idp?.stop()
    other?.stop()
  })

  test('the interface’s token logs in as the role its email names', async () => {
    const config = await oidc.discovery(
      new URL(idp.issuer),
      'platform-console',
      undefined,
      oidc.None(),
      {
        execute: [oidc.allowInsecureRequests],
      }
    )
    const verifier = oidc.randomPKCECodeVerifier()
    const address = oidc.buildAuthorizationUrl(config, {
      redirect_uri: 'https://app.example.test/',
      scope: 'openid email',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    })
    const back = await passwordSignIn(address.href)
    const tokens = await oidc.authorizationCodeGrant(config, new URL(back.location), {
      pkceCodeVerifier: verifier,
    })
    expect(await login('admin@example.test', tokens.access_token)).toEqual({
      role: 'admin@example.test',
    })
    expect(await login('admin@example.test', tokens.id_token!)).toEqual({
      role: 'admin@example.test',
    })
    // A token names one role, and no other.
    expect((await login('alice@example.com', tokens.access_token)).error).toContain(
      'OAuth bearer authentication failed'
    )
  })

  test('psql’s device flow token, asked for with no scope, logs in too', async () => {
    const authz = JSON.parse(
      (await post(`${idp.issuer}/device/code`, { client_id: 'platform-psql' })).html
    )
    const page = await visit(authz.verification_uri_complete)
    const chosen = await post(action(page.html, idp.issuer), { user_code: authz.user_code })
    const form = await visit(new URL(chosen.location, idp.issuer).href)
    await post(action(form.html, idp.issuer), { login: 'alice@example.com', password: PASSWORD })
    const { html } = await post(`${idp.issuer}/token`, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: authz.device_code,
      client_id: 'platform-psql',
    })
    expect(await login('alice@example.com', JSON.parse(html).access_token)).toEqual({
      role: 'alice@example.com',
    })
  })

  test('a forged, foreign or expired token does not', async () => {
    const address = `${idp.issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid+email`
    const exchange = async (issuer: string) => {
      const verifier = 'v'.repeat(43)
      const challenge = Buffer.from(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
      ).toString('base64url')
      const back = await passwordSignIn(
        `${address.replace(idp.issuer, issuer)}&code_challenge=${challenge}&code_challenge_method=S256`
      )
      const { html } = await post(`${issuer}/token`, {
        grant_type: 'authorization_code',
        client_id: 'platform-console',
        code: new URL(back.location).searchParams.get('code')!,
        code_verifier: verifier,
        redirect_uri: 'https://app.example.test/',
      })
      return JSON.parse(html).access_token as string
    }
    const good = await exchange(idp.issuer)
    const [head, body, signature] = good.split('.')
    const forged = `${head}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), email: 'alice@example.com' })).toString('base64url')}.${signature}`
    expect((await login('alice@example.com', forged)).error).toContain(
      'OAuth bearer authentication failed'
    )
    // Another issuer's token, even for the same address.
    expect((await login('admin@example.test', await exchange(other.issuer))).error).toContain(
      'OAuth bearer authentication failed'
    )

    // The same claims under the issuer's own key: expired, and not.
    const signer = await loadSigner(idp.storage)
    const now = Math.floor(Date.now() / 1000)
    const payload = JSON.parse(Buffer.from(body!, 'base64url').toString())
    expect(
      (
        await login(
          'admin@example.test',
          await signer.sign({ ...payload, iat: now - 120, exp: now - 60 })
        )
      ).error
    ).toContain('OAuth bearer authentication failed')
    expect(
      await login('admin@example.test', await signer.sign({ ...payload, iat: now, exp: now + 60 }))
    ).toEqual({
      role: 'admin@example.test',
    })
    expect(await login('admin@example.test', good)).toEqual({ role: 'admin@example.test' })
  }, 30_000)
})
