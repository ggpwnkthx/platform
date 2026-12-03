/**
 * The issuer's endpoints, every one under the issuer's path:
 *
 *   GET  /.well-known/openid-configuration   discovery
 *   GET  /keys                               the signing keys (JWKS)
 *   GET  /auth                               authorization code flow; PKCE (S256) for public clients
 *   GET  /auth/{connector}, POST /auth/local the chosen way of signing in
 *   GET  /callback                           an upstream OIDC provider's answer
 *   POST /token                              authorization_code, refresh_token and device_code grants
 *   POST /device/code                        device authorization (RFC 8628), as libpq asks for it
 *   GET  /device, POST /device               where a person types a device's code
 *   GET  /assets/*, …, /robots.txt           the pages' files (src/pages.ts)
 *   GET  /healthz
 *
 * Every sign-in goes straight back to the application: there is no consent screen and no
 * session, so each one asks the person's connector again. What is in flight (sign-ins, codes, device requests) is held in memory.
 * A refresh token is the one thing kept in storage: with it the token is renewed without the
 * person's connector being asked again, so a reader stays signed in while they work.
 */
import type { Client, Config, ConnectorConfig } from './config.ts'
import { hash, loadSigner, random, same } from './keys.ts'
import * as oidc from './oidc.ts'
import type { Storage } from './storage.ts'
import { Pages } from './pages.ts'

export interface Identity {
  connectorId: string
  userId: string
  username: string
  preferredUsername: string
  name: string
  email: string
  emailVerified: boolean
  /** When the person signed in, in seconds. */
  authTime: number
}
interface AuthRequest {
  id: string
  clientId: string
  redirectURI: string
  scopes: string[]
  state: string
  nonce: string
  challenge: string
  /** The device code, when this sign-in approves a device. */
  device?: string
  upstream?: { connector: string } & oidc.Pending
  expires: number
}
interface Code extends AuthRequest {
  identity: Identity
}
interface DeviceRequest {
  deviceCode: string
  userCode: string
  clientId: string
  scopes: string[]
  identity?: Identity
  expires: number
}

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'
const SCOPES = ['openid', 'email', 'profile']
const STATUS: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  404: 'Not Found',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
}

/**
 * Entries that are forgotten when they expire, and swept from memory a little later. Anyone
 * may start a sign-in, so there is a ceiling: past it, the oldest entry makes way.
 */
class Expiring<V extends { expires: number }> {
  private readonly entries = new Map<string, V>()
  constructor(private readonly limit = 100_000) {}
  get(key: string | null): V | undefined {
    const value = key ? this.entries.get(key) : undefined
    return value && value.expires > Date.now() ? value : undefined
  }
  /** Like get, but an entry expired less than ten minutes ago is still returned. */
  peek(key: string | null): V | undefined {
    return key ? this.entries.get(key) : undefined
  }
  set(key: string, value: V) {
    this.entries.set(key, value)
    if (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value!)
  }
  delete(key: string) {
    this.entries.delete(key)
  }
  sweep() {
    const before = Date.now() - 600_000
    for (const [key, value] of this.entries) if (value.expires < before) this.entries.delete(key)
  }
}

/**
 * Failed attempts by a key (an address, an account), counted over a window. Past the limit,
 * the key waits until its oldest counted failure leaves the window. A success clears nothing,
 * so an attacker's own account cannot buy more guesses at someone else's.
 */
class Failures {
  private readonly entries = new Map<string, number[]>()
  constructor(
    readonly limit: number,
    readonly window: number,
    private readonly cap = 100_000
  ) {}
  private recent(key: string, now: number) {
    return (this.entries.get(key) ?? []).filter((t) => t > now - this.window)
  }
  /** Seconds until the key may try again: 0 when it may now. */
  wait(key: string): number {
    const now = Date.now()
    const times = this.recent(key, now)
    return times.length < this.limit ? 0 : Math.ceil((times[0]! + this.window - now) / 1000)
  }
  add(key: string) {
    const now = Date.now()
    const times = [...this.recent(key, now), now].slice(-this.limit)
    this.entries.delete(key)
    this.entries.set(key, times)
    if (this.entries.size > this.cap) this.entries.delete(this.entries.keys().next().value!)
  }
  sweep() {
    const before = Date.now() - this.window
    for (const [key, times] of this.entries)
      if (times[times.length - 1]! <= before) this.entries.delete(key)
  }
}

/** Failed password sign-ins and device codes from one address, in 15 minutes. */
export const ADDRESS_LIMIT = 20
/** Failed password sign-ins at one account, from anywhere, in 15 minutes. */
export const ACCOUNT_LIMIT = 50
const FAILURE_WINDOW = 15 * 60_000

/** What the server knows of the connection: Bun's server, which knows the peer's address. */
export interface Peer {
  requestIP(request: Request): { address: string } | null
}

export function log(message: string, fields: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'test') return
  console.log(JSON.stringify({ time: new Date().toISOString(), msg: message, ...fields }))
}

export async function createApp(config: Config, storage: Storage) {
  const signer = await loadSigner(storage)
  const pages = Pages.load(config)
  const { issuer, basePath: base, expiry } = config
  const authRequests = new Expiring<AuthRequest>()
  const codes = new Expiring<Code>()
  const devices = new Expiring<DeviceRequest>()
  const userCodes = new Map<string, string>()
  const byAddress = new Failures(ADDRESS_LIMIT, FAILURE_WINDOW)
  const byAccount = new Failures(ACCOUNT_LIMIT, FAILURE_WINDOW)
  const sweeper = setInterval(() => {
    authRequests.sweep()
    codes.sweep()
    devices.sweep()
    byAddress.sweep()
    byAccount.sweep()
    for (const [userCode, deviceCode] of userCodes)
      if (!devices.peek(deviceCode)) userCodes.delete(userCode)
    // The refresh tokens that have ended, and the used ones a little later.
    void storage.sweepRefreshTokens(Date.now()).catch(() => undefined)
  }, 60_000)
  sweeper.unref()
  // An unknown account is checked against this, so a wrong address takes as long as a wrong password.
  const decoy = Bun.password.hash(random(), { algorithm: 'bcrypt', cost: 10 })

  const discovery = {
    issuer,
    authorization_endpoint: `${issuer}/auth`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/keys`,
    device_authorization_endpoint: `${issuer}/device/code`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token', DEVICE_GRANT],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: SCOPES,
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'],
    claims_supported: [
      'iss',
      'sub',
      'aud',
      'exp',
      'iat',
      'auth_time',
      'nonce',
      'email',
      'email_verified',
      'name',
      'preferred_username',
    ],
  }

  // ---------------------------------------------------------------------------------------
  // Responses

  const cors = (request: Request): Record<string, string> => {
    const origin = request.headers.get('origin')
    if (!origin || !(config.allowedOrigins.includes(origin) || config.allowedOrigins.includes('*')))
      return {}
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
  }
  const json = (
    request: Request,
    body: unknown,
    status = 200,
    headers: Record<string, string> = {}
  ) =>
    Response.json(body, {
      status,
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...cors(request), ...headers },
    })
  const oauthError = (request: Request, error: string, description: string, status = 400) =>
    json(request, { error, error_description: description }, status)
  const redirect = (location: string) =>
    new Response(null, { status: 303, headers: { Location: location } })
  const errorPage = (status: number, message: string) =>
    pages.page({ page: 'error', status, title: STATUS[status] ?? `${status}`, message }, status)
  const form = async (request: Request) => new URLSearchParams(await request.text())
  const tooMany = (seconds: number) => {
    const page = errorPage(
      429,
      `Too many failed attempts. Try again in ${Math.ceil(seconds / 60)} minute${seconds > 60 ? 's' : ''}.`
    )
    page.headers.set('Retry-After', `${seconds}`)
    return page
  }

  /**
   * Who is asking: the peer, or, when the peer is a proxy the configuration trusts, the
   * address it says it forwarded for. X-Forwarded-For is read from the right, past the
   * trusted proxies, so an address a client wrote there itself is never the one used.
   */
  const addressOf = (request: Request, peer?: Peer) => {
    let address = peer?.requestIP(request)?.address ?? 'unknown'
    const trusted = (a: string) => config.trustedProxies.includes(a.replace(/^::ffff:/, ''))
    if (!trusted(address)) return address
    const forwarded = (request.headers.get('x-forwarded-for') ?? '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean)
    while (forwarded.length && trusted(address)) address = forwarded.pop()!
    return address
  }
  /** A typed login, as the log keeps it: an address, or not, since a password is sometimes typed there. */
  const loggable = (login: string) => (/^[^@\s]+@[^@\s]+$/.test(login) ? login : '(not an address)')

  // ---------------------------------------------------------------------------------------
  // Clients, connectors and accounts: the configuration's, then storage's.

  const findClient = async (id: string | null): Promise<Client | undefined> =>
    id ? (config.staticClients.find((c) => c.id === id) ?? (await storage.client(id))) : undefined

  const connectorsFor = async (client: Client): Promise<ConnectorConfig[]> => {
    const all: ConnectorConfig[] = config.enablePasswordDB
      ? [{ id: 'local', type: 'local', name: 'Email', config: {} }]
      : []
    for (const c of [...config.connectors, ...(await storage.connectors())]) {
      if (all.some((a) => a.id === c.id)) continue
      if (c.type === 'oidc') all.push(c)
      else
        log('connector skipped: only oidc connectors are supported', {
          connector: c.id,
          type: c.type,
        })
    }
    return client.allowedConnectors.length
      ? all.filter((c) => client.allowedConnectors.includes(c.id))
      : all
  }

  const findAccount = async (email: string) => {
    const lower = email.toLowerCase()
    const known = config.staticPasswords.find((p) => p.email === lower)
    if (known) return { ...known, emailVerified: true }
    return storage.account(lower)
  }

  // ---------------------------------------------------------------------------------------
  // Tokens

  /**
   * The subject: a protobuf of the user and connector IDs, as Dex made it, so a subject
   * recorded while the platform ran Dex still names the same person.
   */
  const subject = (identity: Identity) => {
    const field = (tag: number, text: string) => {
      const bytes = Buffer.from(text)
      const length: number[] = []
      for (let n = bytes.length; ; n >>>= 7) {
        if (n < 128) {
          length.push(n)
          break
        }
        length.push((n & 127) | 128)
      }
      return Buffer.concat([Buffer.from([tag, ...length]), bytes])
    }
    return Buffer.concat([
      field(0x0a, identity.userId),
      field(0x12, identity.connectorId),
    ]).toString('base64url')
  }

  /**
   * A refresh token for the person: opaque, random, and kept by its hash alone. With it the
   * token may be renewed without asking the person's connector again, which is what keeps a
   * reader signed in while they work.
   *
   * Every token of a chain carries the hash of the token it began with, so that a copied
   * token ends its own chain alone.
   */
  const mintRefresh = async (
    client: Client,
    scopes: string[],
    identity: Identity,
    family?: string
  ) => {
    const token = random(32)
    const id = await hash(token)
    const now = Date.now()
    await storage.addRefreshToken({
      id,
      clientId: client.id,
      family: family ?? id,
      identity,
      scopes,
      created: now,
      expires: now + expiry.refreshTokens * 1000,
      used: 0,
    })
    return token
  }

  const issue = async (
    request: Request,
    client: Client,
    scopes: string[],
    identity: Identity,
    nonce = '',
    refresh?: string
  ) => {
    const now = Math.floor(Date.now() / 1000)
    const claims: Record<string, unknown> = {
      iss: issuer,
      sub: subject(identity),
      aud: client.id,
      exp: now + Math.floor(expiry.idTokens),
      iat: now,
    }
    if (scopes.includes('email'))
      Object.assign(claims, { email: identity.email, email_verified: identity.emailVerified })
    if (scopes.includes('profile')) {
      claims.name = identity.name || identity.username
      if (identity.preferredUsername) claims.preferred_username = identity.preferredUsername
    }
    const body: Record<string, unknown> = {
      // A JWT, as PostgreSQL's validator reads it: it carries the same claims as the ID token.
      access_token: await signer.sign({ ...claims, scope: scopes.join(' ') }),
      token_type: 'bearer',
      expires_in: Math.floor(expiry.idTokens),
      scope: scopes.join(' '),
    }
    if (scopes.includes('openid'))
      body.id_token = await signer.sign({
        ...claims,
        auth_time: identity.authTime,
        ...(nonce ? { nonce } : {}),
      })
    // The refresh token, with the token it may renew: the reader's session goes on.
    if (refresh) {
      body.refresh_token = refresh
      body.refresh_expires_in = Math.floor(expiry.refreshTokens)
    }
    return json(request, body)
  }

  const authenticate = async (request: Request, params: URLSearchParams) => {
    let id = params.get('client_id')
    let secret = params.get('client_secret')
    const header = request.headers.get('authorization')
    if (header && /^basic /i.test(header)) {
      const pair = Buffer.from(header.slice(6).trim(), 'base64').toString()
      const colon = pair.indexOf(':')
      if (colon < 0) return undefined
      try {
        id = decodeURIComponent(pair.slice(0, colon).replace(/\+/g, ' '))
        secret = decodeURIComponent(pair.slice(colon + 1).replace(/\+/g, ' '))
      } catch {
        return undefined
      }
    }
    const client = await findClient(id)
    if (!client) return undefined
    if (!client.public && !(secret && same(secret, client.secret))) return undefined
    return client
  }

  const granted = (requested: string[]) => SCOPES.filter((s) => requested.includes(s))

  // ---------------------------------------------------------------------------------------
  // Signing in

  /** The choice of connector, or the one connector there is. */
  const choose = async (req: AuthRequest) => {
    const client = await findClient(req.clientId)
    const connectors = client ? await connectorsFor(client) : []
    if (!connectors.length) return errorPage(500, 'There is no way to sign in to this application.')
    const link = (c: ConnectorConfig) => `${base}/auth/${encodeURIComponent(c.id)}?req=${req.id}`
    if (connectors.length === 1) return redirect(link(connectors[0]!))
    return pages.page({
      page: 'choose',
      choices: connectors.map((c) => ({ id: c.id, name: c.name, type: c.type, url: link(c) })),
    })
  }

  const authorize = async (url: URL) => {
    const q = url.searchParams
    if (q.has('req') && !q.has('client_id')) {
      const req = authRequests.get(q.get('req'))
      return req ? choose(req) : errorPage(400, 'This sign-in has expired. Start again.')
    }
    const client = await findClient(q.get('client_id'))
    if (!client) return errorPage(400, 'The application is not known here.')
    const redirectURI = q.get('redirect_uri') ?? ''
    if (!client.redirectURIs.includes(redirectURI) || !URL.canParse(redirectURI))
      return errorPage(
        400,
        'The application asked to be answered at an address it has not registered.'
      )
    const state = q.get('state') ?? ''
    const back = (error: string, description: string) => {
      const to = new URL(redirectURI)
      to.searchParams.set('error', error)
      to.searchParams.set('error_description', description)
      if (state) to.searchParams.set('state', state)
      return redirect(to.href)
    }
    if (q.get('response_type') !== 'code')
      return back('unsupported_response_type', 'Only code is supported.')
    const scopes = (q.get('scope') ?? '').split(' ').filter(Boolean)
    if (!scopes.includes('openid')) return back('invalid_scope', 'The openid scope is required.')
    const challenge = q.get('code_challenge') ?? ''
    if (challenge && q.get('code_challenge_method') !== 'S256')
      return back('invalid_request', 'The code challenge method must be S256.')
    if (!challenge && client.public)
      return back('invalid_request', 'A public client must use PKCE.')
    const req: AuthRequest = {
      id: random(),
      clientId: client.id,
      redirectURI,
      scopes: granted(scopes),
      state,
      nonce: q.get('nonce') ?? '',
      challenge,
      expires: Date.now() + expiry.authRequests * 1000,
    }
    authRequests.set(req.id, req)
    return choose(req)
  }

  /** A person is signed in: the application gets a code, or the device its token. */
  const finish = async (req: AuthRequest, identity: Identity, address: string) => {
    authRequests.delete(req.id)
    log('signed in', {
      email: identity.email,
      connector: identity.connectorId,
      client: req.clientId,
      device: !!req.device,
      address,
    })
    if (req.device) {
      const device = devices.get(req.device)
      if (!device || device.identity)
        return errorPage(400, 'The device code has expired. Ask for a new one.')
      device.identity = identity
      const client = await findClient(device.clientId)
      return pages.page({ page: 'device-done', client: client?.name ?? device.clientId })
    }
    const code = random()
    codes.set(code, { ...req, identity, expires: Date.now() + 600_000 })
    const to = new URL(req.redirectURI)
    to.searchParams.set('code', code)
    if (req.state) to.searchParams.set('state', req.state)
    return redirect(to.href)
  }

  /** A connector's settings, or the error page that says it cannot be used. */
  const settingsOf = (chosen: ConnectorConfig) => {
    try {
      return oidc.settings(chosen, issuer)
    } catch (error) {
      log('connector misconfigured', { connector: chosen.id, error: `${(error as Error).message}` })
      return errorPage(500, `${chosen.name} is not configured correctly.`)
    }
  }

  const connector = async (request: Request, url: URL, id: string, peer?: Peer) => {
    const req = authRequests.get(url.searchParams.get('req'))
    if (!req) return errorPage(400, 'This sign-in has expired. Start again.')
    const client = await findClient(req.clientId)
    const connectors = client ? await connectorsFor(client) : []
    const chosen = connectors.find((c) => c.id === id)
    if (!chosen) return errorPage(404, `There is no way to sign in called ${id}.`)
    if (chosen.type === 'oidc') {
      const settings = settingsOf(chosen)
      if (settings instanceof Response) return settings
      try {
        const { url: to, pending } = await oidc.start(settings, req.id)
        req.upstream = { connector: chosen.id, ...pending }
        return redirect(to)
      } catch (error) {
        log('upstream sign-in failed', {
          connector: chosen.id,
          error: `${(error as Error).message}`,
        })
        return errorPage(502, `${chosen.name} cannot be reached: ${(error as Error).message}`)
      }
    }
    const page = (username: string, invalid: boolean) =>
      pages.page({
        page: 'password',
        action: `${base}/auth/local?req=${req.id}`,
        back: connectors.length > 1 ? `${base}/auth?req=${req.id}` : '',
        username,
        invalid,
      })
    if (request.method !== 'POST') return page('', false)
    const params = await form(request)
    const login = (params.get('login') ?? '').trim()
    const address = addressOf(request, peer)
    const accountKey = login.toLowerCase()
    // Checked before the password is, so a limited guess costs nothing and learns nothing.
    const wait = Math.max(byAddress.wait(address), byAccount.wait(accountKey))
    if (wait) {
      log('sign-in refused', { account: loggable(login), address, reason: 'too many failures' })
      return tooMany(wait)
    }
    const account = login ? await findAccount(login) : undefined
    // A hash that is not bcrypt, written by hand into storage, fails like a wrong password.
    const valid = await Bun.password
      .verify(params.get('password') ?? '', account?.hash ?? (await decoy))
      .catch(() => false)
    if (!account || !valid) {
      byAddress.add(address)
      if (login) byAccount.add(accountKey)
      log('sign-in refused', {
        account: loggable(login),
        address,
        reason: account ? 'wrong password' : 'no such account',
      })
      return page(login, true)
    }
    return finish(
      req,
      {
        connectorId: 'local',
        userId: account.userID,
        username: account.username,
        preferredUsername: account.username,
        name: account.name,
        email: account.email,
        emailVerified: account.emailVerified,
        authTime: Math.floor(Date.now() / 1000),
      },
      address
    )
  }

  const callback = async (request: Request, url: URL, peer?: Peer) => {
    const q = url.searchParams
    const req = authRequests.get(q.get('state'))
    if (!req?.upstream) return errorPage(400, 'This sign-in has expired. Start again.')
    const client = await findClient(req.clientId)
    const chosen = (client ? await connectorsFor(client) : []).find(
      (c) => c.id === req.upstream!.connector
    )
    if (!chosen) return errorPage(400, 'The way this sign-in began is no longer offered.')
    if (q.has('error'))
      return errorPage(
        400,
        `${chosen.name} refused the sign-in: ${q.get('error_description') || q.get('error')}`
      )
    const settings = settingsOf(chosen)
    if (settings instanceof Response) return settings
    try {
      const identity = await oidc.finish(settings, chosen.id, q.get('code') ?? '', req.upstream)
      return finish(req, identity, addressOf(request, peer))
    } catch (error) {
      log('upstream sign-in failed', {
        connector: chosen.id,
        address: addressOf(request, peer),
        error: `${(error as Error).message}`,
      })
      return errorPage(502, `The sign-in with ${chosen.name} failed: ${(error as Error).message}.`)
    }
  }

  // ---------------------------------------------------------------------------------------
  // The token endpoint and the device flow

  const token = async (request: Request) => {
    const params = await form(request)
    const client = await authenticate(request, params)
    if (!client)
      return oauthError(
        request,
        'invalid_client',
        'The client is not known, or its secret is wrong.',
        401
      )
    const grant = params.get('grant_type')
    if (grant === 'authorization_code') {
      const key = params.get('code')
      const code = codes.get(key)
      if (key) codes.delete(key)
      if (!code || code.clientId !== client.id)
        return oauthError(request, 'invalid_grant', 'The code is not valid.')
      if (params.get('redirect_uri') !== code.redirectURI)
        return oauthError(
          request,
          'invalid_grant',
          'The redirect_uri is not the one the code was issued for.'
        )
      const verifier = params.get('code_verifier') ?? ''
      if (code.challenge || verifier) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
        if (!verifier || !same(Buffer.from(digest).toString('base64url'), code.challenge))
          return oauthError(
            request,
            'invalid_grant',
            'The code_verifier does not match the code challenge.'
          )
      }
      return issue(
        request,
        client,
        code.scopes,
        code.identity,
        code.nonce,
        await mintRefresh(client, code.scopes, code.identity)
      )
    }
    if (grant === 'refresh_token') {
      const presented = params.get('refresh_token') ?? ''
      const found = presented ? await storage.refreshToken(await hash(presented)) : undefined
      if (!found || found.clientId !== client.id)
        return oauthError(request, 'invalid_grant', 'The refresh token is not valid.')
      if (found.used) {
        // The token was used already, so a copy of it is in use: the chain it belongs to
        // ends, and the person signs in again.
        await storage.revokeRefreshTokens(found.family)
        log('refresh token reused', { email: found.identity.email, client: found.clientId })
        return oauthError(request, 'invalid_grant', 'The refresh token has already been used.')
      }
      if (found.expires <= Date.now())
        return oauthError(request, 'invalid_grant', 'The refresh token has expired.')
      // A token is good once: it is used, and another one takes its place.
      await storage.useRefreshToken(found.id)
      const refresh = await mintRefresh(client, found.scopes, found.identity, found.family)
      return issue(request, client, found.scopes, found.identity, '', refresh)
    }
    if (grant === DEVICE_GRANT) {
      const key = params.get('device_code')
      const device = devices.peek(key)
      if (!device || device.clientId !== client.id)
        return oauthError(request, 'invalid_grant', 'The device code is not valid.')
      if (device.expires <= Date.now())
        return oauthError(request, 'expired_token', 'The device code has expired.')
      if (!device.identity)
        return oauthError(request, 'authorization_pending', 'The person has not signed in yet.')
      devices.delete(device.deviceCode)
      userCodes.delete(device.userCode)
      return issue(request, client, device.scopes, device.identity)
    }
    return oauthError(
      request,
      'unsupported_grant_type',
      'Only authorization_code, refresh_token and device_code are supported.'
    )
  }

  const deviceCode = async (request: Request) => {
    const params = await form(request)
    const client = await authenticate(request, params)
    if (!client)
      return oauthError(
        request,
        'invalid_client',
        'The client is not known, or its secret is wrong.',
        401
      )
    // libpq asks for no scope unless told to: a database login needs the email.
    const requested = (params.get('scope') ?? '').split(' ').filter(Boolean)
    const scopes = granted(requested.length ? requested : ['openid', 'email'])
    const letters = 'BCDFGHJKLMNPQRSTVWXZ'
    let userCode: string
    do {
      const picks = [...crypto.getRandomValues(new Uint8Array(32))]
        .filter((b) => b < 240)
        .slice(0, 8)
      const chars = picks.map((b) => letters[b % 20]).join('')
      userCode = `${chars.slice(0, 4)}-${chars.slice(4)}`
    } while (userCode.length !== 9 || userCodes.has(userCode))
    const device: DeviceRequest = {
      deviceCode: random(32),
      userCode,
      clientId: client.id,
      scopes,
      expires: Date.now() + expiry.deviceRequests * 1000,
    }
    devices.set(device.deviceCode, device)
    userCodes.set(userCode, device.deviceCode)
    return json(request, {
      device_code: device.deviceCode,
      user_code: userCode,
      verification_uri: `${issuer}/device`,
      verification_uri_complete: `${issuer}/device?user_code=${userCode}`,
      expires_in: Math.floor(expiry.deviceRequests),
      interval: 5,
    })
  }

  const devicePage = async (request: Request, url: URL, peer?: Peer) => {
    const page = (userCode: string, invalid: boolean) =>
      pages.page({ page: 'device', action: `${base}/device`, userCode, invalid })
    if (request.method !== 'POST') return page(url.searchParams.get('user_code') ?? '', false)
    const address = addressOf(request, peer)
    const wait = byAddress.wait(address)
    if (wait) {
      log('device code refused', { address, reason: 'too many failures' })
      return tooMany(wait)
    }
    const typed = ((await form(request)).get('user_code') ?? '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
    const userCode = `${typed.slice(0, 4)}-${typed.slice(4)}`
    const device = devices.get(userCodes.get(userCode) ?? null)
    if (!device || device.identity) {
      byAddress.add(address)
      log('device code refused', { address, reason: device ? 'already used' : 'no such code' })
      return page(userCode, true)
    }
    const req: AuthRequest = {
      id: random(),
      clientId: device.clientId,
      redirectURI: '',
      scopes: device.scopes,
      state: '',
      nonce: '',
      challenge: '',
      device: device.deviceCode,
      expires: device.expires,
    }
    authRequests.set(req.id, req)
    return choose(req)
  }

  // ---------------------------------------------------------------------------------------
  // Routing

  const corsPaths = new Set([
    '/.well-known/openid-configuration',
    '/keys',
    '/token',
    '/device/code',
  ])

  async function route(request: Request, peer?: Peer): Promise<Response> {
    const url = new URL(request.url)
    if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`))
      return new Response('Not found', { status: 404 })
    const path = url.pathname.slice(base.length) || '/'
    const { method } = request
    if (method === 'OPTIONS' && corsPaths.has(path)) {
      const headers = cors(request)
      if (headers['Access-Control-Allow-Origin']) {
        headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
        headers['Access-Control-Allow-Headers'] =
          request.headers.get('access-control-request-headers') ??
          'Authorization, Content-Type, Accept'
        headers['Access-Control-Max-Age'] = '600'
      }
      return new Response(null, { status: 204, headers })
    }
    const get = method === 'GET' || method === 'HEAD'
    if (get && path === '/.well-known/openid-configuration')
      return json(request, discovery, 200, { 'Cache-Control': 'public, max-age=60' })
    if (get && path === '/keys')
      return json(request, signer.jwks, 200, { 'Cache-Control': 'public, max-age=60' })
    if (get && path === '/auth') return authorize(url)
    if (path.startsWith('/auth/') && (get || method === 'POST')) {
      let id: string
      try {
        id = decodeURIComponent(path.slice(6))
      } catch {
        return new Response('Not found', { status: 404 })
      }
      if (method === 'POST' && id !== 'local')
        return new Response('Method not allowed', { status: 405 })
      return connector(request, url, id, peer)
    }
    if (get && path === '/callback') return callback(request, url, peer)
    if (method === 'POST' && path === '/token') return token(request)
    if (method === 'POST' && path === '/device/code') return deviceCode(request)
    if ((get || method === 'POST') && path === '/device') return devicePage(request, url, peer)
    if (get && path === '/healthz') {
      await storage.ping()
      return new Response('ok')
    }
    if (get) {
      const file = pages.file(path.slice(1))
      if (file) return file
    }
    return new Response('Not found', { status: 404 })
  }

  return {
    /** Bun.serve's fetch: give it the server, so the peer's address is known. */
    async fetch(request: Request, peer?: Peer): Promise<Response> {
      try {
        return await route(request, peer)
      } catch (error) {
        log('request failed', {
          path: new URL(request.url).pathname,
          error: `${(error as Error)?.stack ?? error}`,
        })
        return new Response('Internal Server Error', { status: 500 })
      }
    },
    close() {
      clearInterval(sweeper)
    },
  }
}
