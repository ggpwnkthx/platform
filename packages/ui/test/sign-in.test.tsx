import { expect, test } from 'bun:test'
import type { PageState } from '@platform/auth/pages'
import { renderToStaticMarkup } from 'react-dom/server'
import { SignInPages } from '../src/sign-in/Pages.tsx'
import { defineSignIn } from '../src/sign-in/words.ts'
import { ThemeProvider } from '../src/ui/ThemeProvider.tsx'

/**
 * The issuer's sign-in pages, drawn from the state the issuer gives them (packages/auth,
 * src/pages/index.ts). Their forms are the issuer's contract: the fields' names and where they
 * post, and the ids e2e/compose.ts signs in by.
 */
const draw = (state: PageState | null, words = {}) =>
  renderToStaticMarkup(
    <ThemeProvider theme={{ name: 'Campaigns' }}>
      <SignInPages state={state} words={words} />
    </ThemeProvider>
  )
const extra = { site: 'https://app.example.test' }

test('the password form posts what the issuer reads, where it says', () => {
  const html = draw({
    page: 'password',
    action: '/auth/local?req=r1',
    back: '/auth?req=r1',
    username: 'a@example.test',
    invalid: true,
    extra,
  })
  expect(html).toMatch(/<form (?=[^>]*method="post")[^>]*action="\/auth\/local\?req=r1"/)
  expect(html).toMatch(/<input[^>]*id="login"[^>]*name="login"[^>]*value="a@example.test"/)
  expect(html).toMatch(/<input[^>]*id="password"[^>]*name="password"/)
  expect(html).toMatch(/<button (?=[^>]*type="submit")[^>]*id="submit-login"/)
  expect(html).toContain('That email address and password do not match an account.')
  expect(html).toContain('href="/auth?req=r1"')
  expect(html).toContain('Sign in to Campaigns')
  expect(html).toContain('href="https://app.example.test"')
})

test("the stack's administrator is filled in, and the password awaited", () => {
  const html = draw({
    page: 'password',
    action: '/auth/local?req=r1',
    back: '',
    username: '',
    invalid: false,
    extra: { admin: 'admin@localhost' },
  })
  expect(html).toMatch(/<input[^>]*id="login"[^>]*value="admin@localhost"/)
  expect(html).not.toContain('login-error')
  expect(html).not.toContain('another way')
})

test('the choice, the device pages and the error', () => {
  const choose = draw({
    page: 'choose',
    choices: [
      { id: 'local', name: 'Email', type: 'local', url: '/auth/local?req=r1' },
      { id: 'corp', name: 'Corporate', type: 'oidc', url: '/auth/corp?req=r1' },
    ],
    extra,
  })
  expect(choose).toContain('href="/auth/corp?req=r1"')
  expect(choose).toContain('Continue with Corporate')
  const device = draw({
    page: 'device',
    action: '/device',
    userCode: 'ABCD-EFGH',
    invalid: false,
    extra,
  })
  expect(device).toMatch(/<form (?=[^>]*method="post")[^>]*action="\/device"/)
  expect(device).toMatch(/<input[^>]*id="user_code"[^>]*name="user_code"[^>]*value="ABCD-EFGH"/)
  expect(draw({ page: 'device-done', client: 'psql', extra })).toContain('psql is signed in')
  const error = draw({
    page: 'error',
    status: 400,
    title: 'Bad Request',
    message: 'Expired.',
    extra,
  })
  expect(error).toContain('Expired.')
  expect(error).toContain('400 Bad Request')
  expect(draw(null)).toContain('The issuer gave this page nothing to show.')
})

test("the site's words: under the heading, under the sign-in, and at the foot", () => {
  const words = defineSignIn({
    tagline: 'For every tenant.',
    note: 'Ask an administrator.',
    footer: 'An example.',
  })
  const html = draw({ page: 'choose', choices: [], extra }, words)
  expect(html).toContain('For every tenant.')
  expect(html).toContain('Ask an administrator.')
  expect(html).toContain('<footer')
  // The note is about signing in: an error page has none.
  expect(
    draw({ page: 'error', status: 400, title: 'Bad Request', message: 'x', extra }, words)
  ).not.toContain('Ask an administrator.')
})
