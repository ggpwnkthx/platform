/**
 * The provider's published documents: its discovery document, which says where to send the
 * person and where to exchange the code, and its keys, which the ID token is verified with.
 * They are kept for an hour, or until they are asked for afresh.
 */
import type { Provider } from './types.ts'

export interface ProviderEntry {
  at: number
  provider: Provider
  keys?: JsonWebKey[]
}

const providers = new Map<string, ProviderEntry>()

export async function getJSON(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) })
  // biome-ignore lint/suspicious/noExplicitAny: a provider's JSON, read field by field below
  const body = (await response.json().catch(() => null)) as Record<string, any> | null
  return { response, body: body ?? {} }
}

export async function discover(issuer: string, fresh = false): Promise<ProviderEntry> {
  const cached = providers.get(issuer)
  if (cached && !fresh && Date.now() - cached.at < 3600_000) return cached
  const { response, body } = await getJSON(
    `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`
  )
  if (!response.ok) throw new Error(`${issuer} has no discovery document (${response.status}).`)
  if (body.issuer !== issuer) throw new Error(`${issuer} calls itself ${body.issuer}.`)
  const entry: ProviderEntry = {
    at: Date.now(),
    provider: body as Provider,
    keys: undefined,
  }
  providers.set(issuer, entry)
  return entry
}

/** The provider's signing keys, read once and kept until the provider's set changes. */
export async function keysOf(entry: ProviderEntry): Promise<JsonWebKey[]> {
  if (entry.keys) return entry.keys
  const { response, body } = await getJSON(entry.provider.jwks_uri)
  if (!response.ok || !Array.isArray(body.keys)) throw new Error('its keys could not be read')
  entry.keys = body.keys
  return entry.keys
}
