/**
 * The page's script. A sign-in loads the page three times, and each load is one function
 * here: leave for the issuer, draw its password page, exchange the code and take SQL.
 */
import { Client, neonConfig } from '@neondatabase/serverless'
import type { PageState } from '@platform/auth/pages'
import { withToken } from '@platform/core/token-client'
import * as oidc from 'openid-client'
import { clientId, database, issuer, origin, relay } from './config.ts'

const passwordForm = document.querySelector<HTMLFormElement>('#password')!
const sqlForm = document.querySelector<HTMLFormElement>('#sql')!
const answer = document.querySelector<HTMLElement>('#answer')!

/** The issuer's endpoints, from its discovery document. The page is a public client: no secret. */
const discover = () => oidc.discovery(new URL(issuer), clientId)

/**
 * First load: leave for the issuer. The PKCE verifier stays in this tab and its hash is sent,
 * so only this tab can exchange the code that comes back. The issuer requires that of a public
 * client, which is why no `state` is sent beside it.
 */
async function signIn() {
  const verifier = oidc.randomPKCECodeVerifier()
  sessionStorage.setItem('verifier', verifier)
  location.assign(
    oidc.buildAuthorizationUrl(await discover(), {
      redirect_uri: `${origin}/`,
      // `email` puts the claim in the tokens that PostgreSQL matches to a role.
      scope: 'openid email',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    })
  )
}

/** Second load: the issuer sent the browser back with `#i=<handle>`. Ask it what to draw. */
async function askPassword(handle: string) {
  const response = await fetch(`${issuer}/interaction/${encodeURIComponent(handle)}`)
  if (!response.ok) throw new Error('This sign-in has expired.')
  const state: PageState = await response.json()
  if (state.page !== 'password')
    throw new Error(state.page === 'error' ? state.message : `No ${state.page} page is drawn here.`)
  // The form posts `login` and `password` to the issuer, which answers with a redirect: on
  // to this page with `?code=`, or back to this form when they did not match.
  passwordForm.action = state.action
  passwordForm.login.value = state.username
  passwordForm.hidden = false
  if (state.invalid) answer.textContent = 'The email or password did not match.'
}

/** Third load: the issuer sent the browser back with `?code=`. Exchange it, then take SQL. */
async function signedIn(callback: URL) {
  // A code is good once. It leaves the address, so a reload starts a new sign-in.
  history.replaceState(null, '', '/')
  const tokens = await oidc.authorizationCodeGrant(await discover(), callback, {
    pkceCodeVerifier: sessionStorage.getItem('verifier') ?? undefined,
  })
  // The ID token says who signed in. PostgreSQL has a role of that name.
  const user = tokens.claims()?.email
  if (typeof user !== 'string') throw new Error('The issuer named no email.')

  sqlForm.hidden = false
  sqlForm.onsubmit = async (event) => {
    event.preventDefault()
    try {
      // The access token is the login. It is kept in memory, and opens a session when a
      // statement needs one.
      session ??= await connect(user, tokens.access_token)
      // A script of several statements is answered once for each.
      const results = [await session.query(sqlForm.statement.value)].flat()
      answer.textContent = results.map((result) => JSON.stringify(result.rows, null, 2)).join('\n')
    } catch (error) {
      failed(error)
    }
  }
}

/** The driver's Client, answering PostgreSQL's OAuth challenge with the `token` it is given. */
const TokenClient = withToken(Client)
let session: Client | undefined

/** A PostgreSQL session through the relay, as the role the token names. */
async function connect(user: string, token: string) {
  // The driver speaks PostgreSQL's protocol over a WebSocket, and adds `wss://` itself. TLS is
  // the WebSocket's, so the driver asks PostgreSQL for none.
  neonConfig.wsProxy = () => `${relay}/pg`
  // PostgreSQL asks for the token. The driver must wait for the question, and not send ahead.
  neonConfig.pipelineConnect = false
  // The driver's types do not know `token`, so the login is not written inside the call.
  const login = { user, database, token }
  const client = new TokenClient(login)
  // The relay ends a session after 15 minutes, and the token outlives it. The session is
  // forgotten, and the next statement opens another with the same token.
  client.on('error', () => {
    session = undefined
  })
  await client.connect()
  return client
}

/** A WebSocket that does not open gives the page no reason, so the likely ones are named. */
function failed(error: unknown) {
  answer.textContent =
    error instanceof Error
      ? `ERROR: ${error.message}`
      : `ERROR: no WebSocket to the relay. Is it running, has the browser accepted its ` +
        `certificate at https://${relay}/health, and does RELAY_ORIGINS name ${location.origin}?`
}

// Which load this is: the address says. The issuer's answer is in the query, a code or an error.
const here = new URL(location.href)
const handle = new URLSearchParams(here.hash.slice(1)).get('i')
const step = handle ? askPassword(handle) : here.search ? signedIn(here) : signIn()
step.catch(failed)
