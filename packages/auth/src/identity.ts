/**
 * Who a person is, as the issuer knows them once they have signed in: the connector they
 * signed in with, the user the connector knows them as, and the claims their tokens carry.
 */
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
