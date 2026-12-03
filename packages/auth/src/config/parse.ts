/**
 * The configuration, read from YAML or JSON, or from a TypeScript or JavaScript module whose
 * default export is the object (or a function that returns it). Its keys are named as Dex
 * named the same things. A top-level key the issuer does not know is reported and ignored; a
 * value or a connector setting it cannot honour stops it, so a feature that is not here, such
 * as a restriction on who may sign in, is never silently assumed.
 */
import { resolve } from 'node:path'
import { connector, staticClient, staticPassword, storage } from './sections.ts'
import type { Config } from './types.ts'
import { duration, expandEnv, list, object, optional, string, strings } from './values.ts'

/** The top-level keys the issuer knows. */
const known = new Set([
  'issuer',
  'storage',
  'web',
  'frontend',
  'oauth2',
  'expiry',
  'staticClients',
  'connectors',
  'enablePasswordDB',
  'staticPasswords',
])

export async function loadConfig(file: string): Promise<Config> {
  const path = resolve(file)
  let raw: unknown
  if (/\.[cm]?[jt]sx?$/.test(path)) {
    const value = (await import(path)).default
    raw = typeof value === 'function' ? await value() : value
  } else {
    raw = Bun.YAML.parse(await Bun.file(path).text())
  }
  return parseConfig(raw)
}

export function parseConfig(raw: unknown, warn = (m: string) => console.warn(m)): Config {
  const root = object(raw, 'the configuration')
  for (const key of Object.keys(root))
    if (!known.has(key)) warn(`auth ignores the configuration's ${key}: it is not supported.`)

  const issuer = string(root.issuer, 'issuer').replace(/\/+$/, '')
  const url = new URL(issuer)
  if (!/^https?:$/.test(url.protocol) || url.search || url.hash)
    throw new Error(`issuer: ${issuer} must be an http(s) URL with no query or fragment.`)

  const web = object(root.web ?? {}, 'web')
  const http = string(web.http ?? '0.0.0.0:5556', 'web.http')
  const colon = http.lastIndexOf(':')
  const port = Number(http.slice(colon + 1))
  if (colon < 0 || !Number.isInteger(port)) throw new Error(`web.http: ${http} is not host:port.`)
  if (web.https)
    throw new Error('web.https is not supported: terminate TLS in front of the issuer.')

  const frontend = object(root.frontend ?? {}, 'frontend')
  for (const key of Object.keys(frontend))
    if (!['site', 'path', 'extra'].includes(key))
      warn(`auth ignores frontend.${key}: the pages are the client's own (frontend.site).`)
  const extra = object(frontend.extra ?? {}, 'frontend.extra')
  const site = string(frontend.site, 'frontend.site').replace(/\/+$/, '')
  const pages = new URL(site)
  if (!/^https?:$/.test(pages.protocol))
    throw new Error('frontend.site: it must be an http(s) URL, where the pages are.')

  const oauth2 = object(root.oauth2 ?? {}, 'oauth2')
  const responseTypes = strings(oauth2.responseTypes ?? ['code'], 'oauth2.responseTypes')
  if (responseTypes.some((type) => type !== 'code'))
    throw new Error('oauth2.responseTypes: the issuer issues authorization codes alone ([code]).')

  const expiry = object(root.expiry ?? {}, 'expiry')
  const enablePasswordDB = root.enablePasswordDB === true
  const staticPasswords = list(root.staticPasswords, 'staticPasswords').map(staticPassword)
  if (staticPasswords.length && !enablePasswordDB)
    warn('staticPasswords are unused: enablePasswordDB is not true.')

  return {
    issuer,
    basePath: url.pathname.replace(/\/+$/, ''),
    storage: storage(object(expandEnv(root.storage ?? { type: 'memory' }), 'storage')),
    http: { hostname: http.slice(0, colon).replace(/^\[|\]$/g, '') || '0.0.0.0', port },
    allowedOrigins: strings(web.allowedOrigins ?? [], 'web.allowedOrigins'),
    trustedProxies: strings(web.trustedProxies ?? [], 'web.trustedProxies'),
    frontend: {
      site,
      path: optional(frontend.path) ?? '/sign-in/',
      extra: {
        site,
        ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, `${v ?? ''}`])),
      },
    },
    expiry: {
      idTokens: duration(expiry.idTokens ?? '24h', 'expiry.idTokens'),
      authRequests: duration(expiry.authRequests ?? '24h', 'expiry.authRequests'),
      deviceRequests: duration(expiry.deviceRequests ?? '5m', 'expiry.deviceRequests'),
      refreshTokens: duration(expiry.refreshTokens ?? '168h', 'expiry.refreshTokens'),
    },
    staticClients: list(root.staticClients, 'staticClients').map(staticClient),
    connectors: list(root.connectors, 'connectors').map((item, i) => connector(item, i, issuer)),
    enablePasswordDB,
    staticPasswords,
  }
}
