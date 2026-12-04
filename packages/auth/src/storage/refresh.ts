/**
 * The refresh tokens: what the issuer keeps of the token it gave a person, so that the token
 * may be renewed without asking the person's connector again.
 *
 * The token itself is never kept: only its hash, which is the key it is found by. A copy of
 * the table is therefore no use to anyone: the token it holds cannot be read back.
 */
import type { SQL } from 'bun'
import type { Identity } from '../identity.ts'
import { flag } from './tables.ts'

export interface RefreshToken {
  /** The hash of the token. */
  id: string
  /** The client the token was given to. */
  clientId: string
  /**
   * The chain the token belongs to: the hash of the token it was made from. Every token a
   * renewal gives is of the same chain, and a copied token ends its chain alone.
   */
  family: string
  identity: Identity
  /** The scopes the token was given for. */
  scopes: string[]
  /** When it was made, and when it ends, in milliseconds. */
  created: number
  expires: number
  /** When it was used, in milliseconds: a token is good once. */
  used: number
}

export class RefreshTokens {
  constructor(private readonly sql: SQL) {}

  /** The refresh token of that hash, when it is there. */
  async get(id: string): Promise<RefreshToken | undefined> {
    const [row] = await this.sql`SELECT * FROM refresh_tokens WHERE id = ${id}`
    if (!row) return undefined
    return {
      id: `${row.id}`,
      clientId: `${row.client_id}`,
      family: `${row.family || row.id}`,
      identity: {
        connectorId: `${row.connector_id}`,
        userId: `${row.user_id}`,
        username: row.username || '',
        preferredUsername: row.preferred_username || '',
        name: row.name || '',
        email: `${row.email}`,
        emailVerified: flag(row.email_verified),
        authTime: Number(row.auth_time ?? 0),
      },
      scopes: `${row.scopes ?? ''}`.split(' ').filter(Boolean),
      created: Number(row.created ?? 0),
      expires: Number(row.expires ?? 0),
      used: Number(row.used ?? 0),
    }
  }

  /** Keeps a refresh token: the token itself is not kept, only its hash. */
  async add(token: RefreshToken) {
    const { identity } = token
    await this.sql`INSERT INTO refresh_tokens
      (id, client_id, family, connector_id, user_id, username, preferred_username, name, email,
       email_verified, auth_time, scopes, created, expires, used)
      VALUES (${token.id}, ${token.clientId}, ${token.family},
              ${identity.connectorId}, ${identity.userId},
              ${identity.username}, ${identity.preferredUsername}, ${identity.name}, ${identity.email},
              ${identity.emailVerified}, ${identity.authTime}, ${token.scopes.join(' ')},
              ${token.created}, ${token.expires}, ${token.used})`
  }

  /**
   * The token has been used: it is good once, and this says it was. One statement decides it,
   * so that two uses of one token cannot both be answered with a new one: the first use is
   * the one, and the second is told it was not. It says which of them this was.
   */
  async use(id: string): Promise<boolean> {
    const used = await this.sql`UPDATE refresh_tokens SET used = ${Date.now()}
      WHERE id = ${id} AND used = 0 RETURNING id`
    return used.length > 0
  }

  /** Every token of the chain ends: a token was copied. */
  async revoke(family: string) {
    await this.sql`DELETE FROM refresh_tokens WHERE family = ${family}`
  }

  /** The token is kept no longer, so that it cannot be presented again. */
  async forget(id: string) {
    await this.sql`DELETE FROM refresh_tokens WHERE id = ${id}`
  }

  /** The tokens that have ended are swept away, and the used ones a little later. */
  async sweep(now: number) {
    await this.sql`DELETE FROM refresh_tokens
      WHERE expires < ${now} OR (used > 0 AND used < ${now - 600_000})`
  }
}
