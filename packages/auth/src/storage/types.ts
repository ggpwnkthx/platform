/**
 * What is kept of a person: an account with a password.
 */
export interface Account {
  email: string
  hash: string
  username: string
  userID: string
  name: string
  emailVerified: boolean
}
