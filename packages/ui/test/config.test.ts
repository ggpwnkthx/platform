import { describe, expect, test } from 'bun:test'
import { defaultRuntimeConfig, relayAddress, runtimeConfigFrom } from '../src/config.ts'

/**
 * The relay answers on one path, `/pg`, and on no other. A deployment names the relay by its
 * own address, and the path is the relay's business: these are the addresses that reach it.
 */
describe('the address of the relay', () => {
  test('the path a session is opened on is added when it is left out', () => {
    expect(relayAddress('wss://api.example.com')).toBe('wss://api.example.com/pg')
    expect(relayAddress('wss://api.example.com/')).toBe('wss://api.example.com/pg')
  })
  test('a path that is already there is left alone', () => {
    expect(relayAddress('wss://api.example.com/pg')).toBe('wss://api.example.com/pg')
  })
  test("a path that is not the relay's is not the relay's to answer", () => {
    expect(relayAddress('wss://api.example.com/other')).toBe('wss://api.example.com/other/pg')
  })
  test("the address of the site's own origin is kept", () => {
    expect(relayAddress('/pg')).toBe('/pg')
    expect(relayAddress('/')).toBe('/pg')
  })
  test("the deployment's own relay address carries the path", () => {
    const config = runtimeConfigFrom({ PLATFORM_RELAY_URL: 'wss://api.example.com' })
    expect(config.relay).toBe('wss://api.example.com/pg')
  })
  test("the platform's own default is the path the relay answers on", () => {
    expect(defaultRuntimeConfig.relay).toBe('/pg')
    expect(runtimeConfigFrom({}).relay).toBe('/pg')
  })
})
