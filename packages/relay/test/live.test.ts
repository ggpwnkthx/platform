import { readFileSync } from 'node:fs'
import { test, expect } from 'bun:test'
import { Client, neonConfig, type ClientConfig } from '@neondatabase/serverless'
import { withToken } from '@platform/core/token-client'
import { DriverSocket } from './testkit.ts'

test.skipIf(!process.env.TEST_RELAY_URL)(
  'PostgreSQL 18 validates the bearer, binds the role, and rejects an invalid token',
  async () => {
    const endpoint = new URL(process.env.TEST_RELAY_URL as string)
    expect(endpoint.protocol).toBe('wss:')
    neonConfig.wsProxy = () => endpoint.host + endpoint.pathname
    neonConfig.useSecureWebSocket = true
    neonConfig.pipelineConnect = false
    const ca = process.env.TEST_RELAY_CA ? readFileSync(process.env.TEST_RELAY_CA) : undefined
    neonConfig.webSocketConstructor = class extends DriverSocket {
      constructor(url: string) {
        super(url, ca, process.env.TEST_ORIGIN)
      }
    }
    const TokenClient = withToken(Client)
    const connect = (token: string, user: string) =>
      new TokenClient({
        host: 'relay.invalid',
        database: process.env.PGDATABASE,
        user,
        token,
        ssl: false,
        connectionTimeoutMillis: 5000,
      } as ClientConfig & { token: string })
    const user = process.env.TEST_ROLE,
      token = process.env.TEST_TOKEN
    expect(
      user &&
        token &&
        process.env.TEST_OTHER_ROLE &&
        process.env.PGDATABASE &&
        process.env.TEST_ORIGIN
    ).toBeTruthy()
    const db = connect(token as string, user as string)
    try {
      await db.connect()
      const {
        rows: [row],
      } = await db.query(
        "select session_user, current_setting('server_version_num')::int as version"
      )
      expect(row.session_user).toBe(user)
      expect(Math.floor(row.version / 10000)).toBe(18)
    } finally {
      await db.end()
    }
    for (const denied of [
      connect('invalid-test-token', user as string),
      connect(token as string, process.env.TEST_OTHER_ROLE as string),
    ]) {
      try {
        await expect(denied.connect()).rejects.toThrow()
      } finally {
        await denied.end()
      }
    }
  },
  { timeout: 20000 }
)
