/**
 * The interactions: the issuer says which page is to be shown and what is on it, and the
 * client draws it in its own look. The issuer draws no page of its own, and serves no
 * files: the pages are the client's, at the client's address.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { answer, handleOf, PASSWORD, shown, SITE, start, stateOf, visit } from './helpers.ts'

const authorize = (issuer: string) =>
  `${issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid+email&code_challenge=x&code_challenge_method=S256`

const idp = await start()
const many = await start({
  connectors: [
    {
      type: 'oidc',
      id: 'corporate',
      name: 'Corporate SSO',
      config: {
        issuer: 'https://login.example.test',
        clientID: 'id',
        clientSecret: 'secret',
        redirectURI: 'https://idp.example.test/callback',
      },
    },
  ],
})
afterAll(() => {
  idp.stop()
  many.stop()
})

describe('the issuer sends the browser to the client', () => {
  test('to its own sign-in page, with the handle of what is to be shown', async () => {
    const first = await visit(authorize(idp.issuer))
    expect(first.response.status).toBe(303)
    const to = new URL(first.location)
    expect(`${to.origin}${to.pathname}`).toBe(`${SITE}/sign-in/`)
    // The handle is in the fragment, so that no server's log has it.
    expect(to.hash).toStartWith('#i=')
    const handle = handleOf(to.href)
    const state = await stateOf(idp.issuer, handle)
    expect(state.page).toBe('password')
    expect(state).toMatchObject({ username: '', invalid: false })
    // Every address in the page is the issuer's own, in full: the page is drawn elsewhere.
    expect((state as { action: string }).action).toBe(`${idp.issuer}/interaction/${handle}`)
  })

  test('and the state is for the site alone', async () => {
    const { handle } = await shown(idp.issuer, authorize(idp.issuer))
    const mine = await fetch(`${idp.issuer}/interaction/${handle}`, { headers: { Origin: SITE } })
    expect(mine.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(mine.headers.get('cache-control')).toBe('no-store')
    const elsewhere = await fetch(`${idp.issuer}/interaction/${handle}`, {
      headers: { Origin: 'https://evil.example' },
    })
    expect(elsewhere.headers.get('access-control-allow-origin')).toBeNull()
  })

  test('a handle that is not one is not a page', async () => {
    const gone = await fetch(`${idp.issuer}/interaction/nosuchhandle`)
    expect(gone.status).toBe(404)
  })

  test('the issuer serves no files of its own', async () => {
    for (const path of ['/', '/index.html', '/assets/page.js', '/robots.txt', '/sign-in/'])
      expect((await fetch(`${idp.issuer}${path}`)).status).toBe(404)
  })

  test('an issuer under a path of its own keeps it', async () => {
    const under = await start({ path: '/idp' })
    try {
      const first = await visit(authorize(under.issuer))
      const { state } = await shown(under.issuer, first.location)
      expect((state as { action: string }).action).toStartWith(`${under.issuer}/interaction/`)
      expect((await fetch(`${under.issuer}/interaction/nosuchhandle`)).status).toBe(404)
    } finally {
      under.stop()
    }
  })
})

describe('the answer to a page', () => {
  test('a wrong password is the page again, with what was typed', async () => {
    const { handle, state } = await shown(idp.issuer, authorize(idp.issuer))
    expect(state?.page).toBe('password')
    const done = await answer((state as { action: string }).action, {
      login: 'Admin@Example.test',
      password: 'nope',
    })
    expect(done.response.status).toBe(200)
    expect(done.result.ok).toBe(false)
    const again = await stateOf(idp.issuer, handle)
    expect(again).toMatchObject({ page: 'password', username: 'Admin@Example.test', invalid: true })
  })

  test('the right password is the application, with a code', async () => {
    const { state } = await shown(idp.issuer, authorize(idp.issuer))
    const done = await answer((state as { action: string }).action, {
      login: 'admin@example.test',
      password: PASSWORD,
    })
    expect(done.result.ok).toBe(true)
    const to = new URL(done.result.redirect!)
    expect(`${to.origin}${to.pathname}`).toBe('https://app.example.test/')
    expect(to.searchParams.get('code')).toBeTruthy()
  })

  test('a form that posts is sent on, rather than answered', async () => {
    const { handle, state } = await shown(idp.issuer, authorize(idp.issuer))
    const posted = await fetch((state as { action: string }).action, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: SITE },
      body: new URLSearchParams({ login: 'admin@example.test', password: 'nope' }),
    })
    expect(posted.status).toBe(303)
    // Back to the page it came from, which says the password did not match.
    expect(posted.headers.get('location')).toBe(`${SITE}/sign-in/#i=${handle}`)
    expect(await stateOf(idp.issuer, handle)).toMatchObject({ invalid: true })
  })

  test('an answer from another site is not the page’s own, and is refused', async () => {
    const { handle, state } = await shown(idp.issuer, authorize(idp.issuer))
    const action = (state as { action: string }).action
    // A form posts from anywhere without a preflight: the origin is all that says whose it is.
    for (const origin of ['https://evil.example', 'null', '']) {
      const posted = await fetch(action, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: origin },
        body: new URLSearchParams({ login: 'admin@example.test', password: PASSWORD }),
      })
      expect(posted.status).toBe(403)
    }
    // The page is untouched: the password was not tried, and no code was made.
    expect(await stateOf(idp.issuer, handle)).toMatchObject({ page: 'password', invalid: false })
  })
})

describe('the choice of how to sign in', () => {
  test('is the client’s own page, with the ways in it', async () => {
    const { state } = await shown(many.issuer, authorize(many.issuer))
    expect(state?.page).toBe('choose')
    const choices = (state as { choices: { id: string; url: string }[] }).choices
    expect(choices.map((c) => c.id)).toEqual(['local', 'corporate'])
    // The choices lead to the issuer, in full: the page is drawn at the site's address.
    for (const choice of choices) expect(choice.url).toStartWith(`${many.issuer}/auth/`)
  })
})
