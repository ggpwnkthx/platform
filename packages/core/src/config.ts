/**
 * The deployment's answer to a site's pages: where the issuer is, where the relay is, and
 * which database a session may open. It is written beside the pages as `config.json`, and
 * it is read as the page loads, so that the same files are served for every deployment.
 */
export interface RuntimeConfig {
  issuer: string
  clientId: string
  claim: string
  /** The scopes the sign-in asks the issuer for, space-separated. */
  scope: string
  relay: string
  database: string
  statementTimeoutMs: number
}
const defaultRuntimeConfig: RuntimeConfig = {
  issuer: 'http://idp.localhost:5556',
  clientId: 'platform-console',
  claim: 'email',
  scope: 'openid email',
  relay: '/pg',
  database: 'platform',
  statementTimeoutMs: 15000,
}
/** The deployment's answer: the platform's defaults, then the environment it is built in. */
export const runtimeConfigFrom = (env: Record<string, string | undefined>): RuntimeConfig => ({
  issuer: (env.PLATFORM_ISSUER ?? defaultRuntimeConfig.issuer).replace(/\/+$/, ''),
  clientId: env.PLATFORM_CLIENT_ID ?? defaultRuntimeConfig.clientId,
  claim: env.PLATFORM_CLAIM ?? defaultRuntimeConfig.claim,
  scope: env.PLATFORM_SCOPE ?? defaultRuntimeConfig.scope,
  relay: relayAddress(env.PLATFORM_RELAY_URL ?? defaultRuntimeConfig.relay),
  database: env.PLATFORM_DATABASE_NAME ?? defaultRuntimeConfig.database,
  statementTimeoutMs: Number(
    env.PLATFORM_STATEMENT_TIMEOUT_MS ?? defaultRuntimeConfig.statementTimeoutMs
  ),
})

/**
 * The address of the relay, where a session is opened.
 *
 * The relay answers on one path, `/pg`, and on no other. A deployment names the relay by its
 * own address, and the path is the relay's business: it is added here, so that a deployment
 * cannot get it wrong by leaving it out. An address of the site's own origin is left as it
 * is, for that is where the dev mode's relay is.
 */
const relayAddress = (address: string): string => {
  const relative = !/^[a-z][a-z0-9+.-]*:/i.test(address)
  const url = new URL(address, 'https://relay.invalid')
  if (!url.pathname.endsWith('/pg')) url.pathname = url.pathname.replace(/\/+$/, '') + '/pg'
  return relative ? `${url.pathname}${url.search}` : url.toString()
}

/**
 * The configuration the page was published with, with the relay as a WebSocket address. It
 * is read at the site's own base (`import.meta.env.BASE_URL`, which a build under a path
 * sets), so that a site at the root of its origin and one under a path, as GitHub Pages
 * serves a project's, read the same file beside their pages.
 */
export async function loadConfig(): Promise<RuntimeConfig> {
  const base = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
  const response = await fetch(new URL('config.json', new URL(base, location.href)), {
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('The interface has no configuration: config.json is missing.')
  const config = { ...defaultRuntimeConfig, ...(await response.json()) } as RuntimeConfig
  const relay = new URL(config.relay, location.href)
  if (!/^wss?:$/.test(relay.protocol))
    relay.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return { ...config, issuer: config.issuer.replace(/\/+$/, ''), relay: relay.toString() }
}

/** The headers a CDN serves the site with: the pages reach the issuer and the relay, nothing else. */
export function headersFile(config: RuntimeConfig, inPage = false): string {
  const origin = (url: string) => {
    try {
      return new URL(url).origin.replace(/^http/, url.startsWith('ws') ? 'ws' : 'http')
    } catch {
      return ''
    }
  }
  const headers = {
    'Content-Security-Policy': [
      "default-src 'self'",
      // The in-page PostgreSQL of the dev mode is WebAssembly; the published interface has none.
      `script-src 'self'${inPage ? " 'wasm-unsafe-eval'" : ''}`,
      // The styles are files: the kit writes none at the point of use.
      "style-src 'self'",
      "font-src 'self'",
      "img-src 'self'",
      `connect-src 'self' ${origin(config.issuer)} ${origin(config.relay)}`.trim(),
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  }
  return `/*\n${Object.entries(headers)
    .map(([name, value]) => `  ${name}: ${value}`)
    .join('\n')}\n`
}
