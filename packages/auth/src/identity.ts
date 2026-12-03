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

/**
 * An account with a password, however it is kept: in the configuration, or in the database
 * beside it. The email is in lower case, and the address is verified unless it is said not
 * to be.
 */
export interface Account {
  email: string
  hash: string
  username: string
  userID: string
  name: string
  emailVerified: boolean
}

/**
 * The subject: a protobuf of the user and connector IDs, as Dex made it, so a subject
 * recorded while the platform ran Dex still names the same person.
 */
export const subject = (identity: Identity) => {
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
  const fields = [field(0x0a, identity.userId), field(0x12, identity.connectorId)]
  return Buffer.concat(fields).toString('base64url')
}
