/**
 * The configuration's shape: the issuer's own settings, and the clients, connectors and
 * password accounts it knows without asking the database. The keys are named as Dex named
 * the same things, so a configuration written for Dex is close enough to read here.
 */
export type SslMode = 'disable' | 'require' | 'verify-ca' | 'verify-full'

export interface Client {
  id: string
  secret: string
  name: string
  public: boolean
  redirectURIs: string[]
  allowedConnectors: string[]
}
export interface ConnectorConfig {
  id: string
  type: string
  name: string
  config: Record<string, unknown>
}
export interface StaticPassword {
  email: string
  hash: string
  username: string
  userID: string
  name: string
}
export type StorageConfig =
  | { type: 'memory' }
  | { type: 'sqlite3'; file: string }
  | {
      type: 'postgres'
      host: string
      port: number
      database: string
      user: string
      password: string
      sslMode: SslMode
      caFile?: string
    }

export interface Config {
  /** The issuer exactly as tokens carry it, with no trailing slash. */
  issuer: string
  /** The issuer's path, under which every endpoint is served: '' for none. */
  basePath: string
  storage: StorageConfig
  http: { hostname: string; port: number }
  allowedOrigins: string[]
  /** Peers whose X-Forwarded-For is believed: the proxies in front of the issuer. */
  trustedProxies: string[]
  frontend: {
    /**
     * The client's own pages: where the browser is sent to be shown something. The issuer
     * draws no page of its own (src/server/interaction.ts).
     */
    site: string
    /** The path of the sign-in page on that address. */
    path: string
    /** Values the pages are given as they are. */
    extra: Record<string, string>
  }
  /** Lifetimes in seconds. */
  expiry: {
    idTokens: number
    authRequests: number
    deviceRequests: number
    /** How long a refresh token is a login: it may renew the token it was given with. */
    refreshTokens: number
  }
  staticClients: Client[]
  connectors: ConnectorConfig[]
  enablePasswordDB: boolean
  staticPasswords: StaticPassword[]
}
