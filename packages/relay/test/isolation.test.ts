import { test, expect } from 'bun:test'
import { rmSync } from 'node:fs'
import { startRelay } from '../src/server.ts'
import { certificate, origin } from './testkit.ts'

/**
 * Two relays in one process: each keeps its own counts, and each is exposed on its own port.
 * The registry is per relay, so a scrape of one says nothing of the other.
 */
test('two relays in one process keep their own metrics', { timeout: 10000 }, async () => {
  const { dir, cert, key } = certificate()
  const settings = {
    cert,
    key,
    ca: cert,
    host: 'localhost',
    port: 5432,
    database: 'app',
    origins: [origin],
    listen: 'localhost',
    listenPort: 0,
    max: 10,
    perRole: 4,
    perIP: 4,
    ttl: 15,
    logLevel: 'off' as const,
    metricsBind: '127.0.0.1',
    metricsPort: 0,
  }
  const one = startRelay(settings)
  const other = startRelay(settings)
  try {
    // An origin the relay does not know is refused, and the refusal is counted.
    const refused = await fetch('https://localhost:' + one.port + '/pg', {
      headers: { origin: 'https://elsewhere.example' },
      tls: { ca: cert },
    })
    expect(refused.status).toBe(403)
    const first = await (await fetch('http://127.0.0.1:' + one.metricsPort + '/metrics')).text()
    const second = await (await fetch('http://127.0.0.1:' + other.metricsPort + '/metrics')).text()
    expect(first).toContain('relay_upgrade_total{result="denied_origin"} 1')
    expect(second).not.toContain('relay_upgrade_total{result="denied_origin"}')
    expect(second).toContain('# TYPE relay_upgrade_total counter')
  } finally {
    one.stop()
    other.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
