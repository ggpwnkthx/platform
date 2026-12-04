import { test, expect } from 'bun:test'
import { logLevel } from '../src/log.ts'
import { RelayMetrics } from '../src/metrics.ts'

test('the exposition says what every family is', async () => {
  const metrics = new RelayMetrics()
  metrics.sessions.inc({ outcome: 'ok' })
  metrics.sessions.inc({ outcome: 'ok' })
  metrics.sessions.inc({ outcome: 'expired' })
  metrics.active.set(3)
  const text = await metrics.registry.metrics()
  expect(text).toContain('# HELP relay_sessions_total Sessions, by how they ended.')
  expect(text).toContain('# TYPE relay_sessions_total counter')
  expect(text).toContain('relay_sessions_total{outcome="ok"} 2')
  expect(text).toContain('relay_sessions_total{outcome="expired"} 1')
  expect(text).toContain('# TYPE relay_active_sessions gauge')
  expect(text).toContain('relay_active_sessions 3')
})

test('every family keeps its name and its type', async () => {
  const text = await new RelayMetrics().registry.metrics()
  for (const family of [
    'relay_upgrade_total',
    'relay_sessions_total',
    'relay_auth_total',
    'relay_upstream_failures_total',
    'relay_bytes_total',
  ])
    expect(text).toContain(`# TYPE ${family} counter`)
  for (const family of [
    'relay_active_sessions',
    'relay_logging_in_sessions',
    'relay_pending_bytes',
  ])
    expect(text).toContain(`# TYPE ${family} gauge`)
})

test('two relays keep their own counts', async () => {
  const one = new RelayMetrics()
  const other = new RelayMetrics()
  one.upgrades.inc({ result: 'upgraded' })
  expect(await one.registry.metrics()).toContain('relay_upgrade_total{result="upgraded"} 1')
  expect(await other.registry.metrics()).not.toContain('relay_upgrade_total{result="upgraded"}')
})

test('the log level is one of the three the relay knows', () => {
  expect(logLevel(undefined)).toBe('info')
  expect(logLevel('')).toBe('info')
  expect(logLevel('off')).toBe('off')
  expect(logLevel('debug')).toBe('debug')
  expect(() => logLevel('chatty')).toThrow()
})
