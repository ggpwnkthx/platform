import configuration from '../../deploy/images/auth/config.ts'

/**
 * The issuer the manual's sign-in pictures are taken from: the stacks' own configuration
 * (deploy/images/auth/config.ts, from the environment e2e/manual/playwright.config.ts gives
 * it), held in memory, with two ways to sign in, as an organization would set it up: its own
 * sign-in system (a connector, which the pictures show but never follow) and accounts with
 * a password, of which alice has one. The pages are the published site's own, which the
 * issuer sends the browser to.
 */
/** Alice's password here; sign-in.capture.ts types it. */
const password = 'platform-manual'

export default async function manual() {
  const config = configuration()
  return {
    ...config,
    storage: { type: 'memory' },
    connectors: [
      {
        type: 'oidc',
        id: 'example',
        name: 'Example SSO',
        config: { issuer: 'https://login.example.com', clientID: 'platform' },
      },
    ],
    enablePasswordDB: true,
    staticPasswords: [
      {
        email: 'alice@example.com',
        username: 'alice',
        userID: '4c8f6f0e-0002-4a51-9d4e-a3a1f0c0a002',
        hash: await Bun.password.hash(password, 'bcrypt'),
      },
    ],
  }
}
