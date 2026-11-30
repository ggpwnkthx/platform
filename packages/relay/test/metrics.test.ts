import { test, expect } from 'bun:test'
import { logLevel } from '../src/log.ts'
import { Metrics } from '../src/metrics.ts'

test('the exposition says what every family is', () => {
  const metrics = new Metrics()
  const sessions = metrics.counter('relay_sessions_total', 'Sessions, by how they ended.')
  const active = metrics.gauge('relay_active_sessions', 'Sessions open now.')
  sessions.add({ outcome: 'ok' })
  sessions.add({ outcome: 'ok' })
  sessions.add({ outcome: 'expired' })
  active.set({}, 3)
  const text = metrics.render()
  expect(text).toContain('# HELP relay_sessions_total Sessions, by how they ended.')
  expect(text).toContain('# TYPE relay_sessions_total counter')
  expect(text).toContain('relay_sessions_total{outcome="ok"} 2')
  expect(text).toContain('relay_sessions_total{outcome="expired"} 1')
  expect(text).toContain('# TYPE relay_active_sessions gauge')
  expect(text).toContain('relay_active_sessions 3')
})

test('a label value is escaped, and a counter only goes up', () => {
  const metrics = new Metrics()
  const counter = metrics.counter('relay_sessions_total', 'Sessions.')
  counter.add({ outcome: 'a"b\\c' })
  counter.add({ outcome: 'a"b\\c' }, -1)
  expect(metrics.render()).toContain('relay_sessions_total{outcome="a\\"b\\\\c"} 1')
})

test('every series of a family carries the same label names', () => {
  const metrics = new Metrics()
  const counter = metrics.counter('relay_sessions_total', 'Sessions.')
  counter.add({ outcome: 'ok' })
  counter.add({ outcome: 'ok', extra: 'x' })
  // The extra name is not one of the family's, so it is dropped and the series is the same.
  expect(metrics.render()).toContain('relay_sessions_total{outcome="ok"} 2')
  expect(metrics.render()).not.toContain('extra=')
})

test('the log level is one of the three the relay knows', () => {
  expect(logLevel(undefined)).toBe('info')
  expect(logLevel('')).toBe('info')
  expect(logLevel('off')).toBe('off')
  expect(logLevel('debug')).toBe('debug')
  expect(() => logLevel('chatty')).toThrow()
})
