import { fileURLToPath } from 'node:url'
import configuration from '../../deploy/auth/config.ts'
import { buildSignIn } from '../../packages/ui/vite.ts'

/**
 * The issuer the manual's sign-in pictures are taken from: the stacks' own configuration
 * (deploy/auth/config.ts, from the environment playwright.manual.config.ts gives it), held in
 * memory, with the Campaigns sign-in pages, and two ways to sign in, as an
 * organization would set it up: its own sign-in system (a connector, which the pictures
 * show but never follow) and accounts with a password, of which alice has one.
 */
/** Alice's password here; sign-in.capture.ts types it. */
const password = 'platform-manual'

const site = fileURLToPath(new URL('../../examples/campaigns', import.meta.url))

export default async function manual() {
  const config = configuration()
  // The pages are built into a folder of their own: the site's builds, which start beside
  // this one, each write its .dist-auth again.
  const dir = await buildSignIn(site, `${site}/.dist-auth-manual`)
  return {
    ...config,
    storage: { type: 'memory' },
    frontend: { ...config.frontend, dir },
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
