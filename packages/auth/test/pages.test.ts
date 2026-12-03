/**
 * The sign-in pages: the issuer says which page and what is on it, and a site's build draws
 * it (`frontend.dir`, src/pages/index.ts). Here the build is a stand-in document; the platform's
 * own pages are built and tested by examples/campaigns/test/sign-in.test.ts and drawn by
 * packages/ui/test/sign-in.test.tsx. Without a build the pages are plain forms, which the
 * other tests of this package sign in through.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PageState } from '../src/pages/index.ts'
import { action, PASSWORD, post, start, visit } from './helpers.ts'

const authorize = (issuer: string) =>
  `${issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid+email&code_challenge=x&code_challenge_method=S256`

/** The state a built page was given. */
const stateOf = (html: string): PageState =>
  JSON.parse(/<script type="application\/json" id="sign-in-state">(.*?)<\/script>/s.exec(html)![1]!)

describe('a built document', () => {
  const dir = mkdtempSync(join(tmpdir(), 'auth-pages-'))
  mkdirSync(join(dir, 'assets'))
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><html lang="en"><head><title>Site</title><script type="module" src="./assets/page.js"></script></head><body><div id="root"></div></body></html>'
  )
  writeFileSync(join(dir, 'assets', 'page.js'), 'export {}')
  writeFileSync(join(dir, 'favicon.svg'), '<svg/>')
  const extra = { site: 'https://app.example.test', note: '</script><script>alert(1)</script>' }
  const idp = start({ frontend: { dir, extra }, path: '/idp' })
  afterAll(async () => {
    ;(await idp).stop()
    rmSync(dir, { recursive: true, force: true })
  })

  test('is every page, with its state and a base at the issuer', async () => {
    const { issuer } = await idp
    const first = await visit(authorize(issuer))
    expect(first.location).toStartWith('/idp/auth/local?req=')
    const { response, html } = await visit(new URL(first.location, issuer).href)
    expect(html).toStartWith(
      '<!doctype html><html lang="en"><head><base href="/idp/"><title>Site</title>'
    )
    expect(html).toContain('<div id="root"></div>')
    const state = stateOf(html)
    expect(state).toEqual({
      page: 'password',
      action: first.location.replace('/auth?', '/auth/local?'),
      back: '',
      username: '',
      invalid: false,
      extra,
    })
    // A value cannot close the element it is written in.
    expect(html).not.toContain('<script>alert(1)')
    const csp = response.headers.get('content-security-policy')!
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("style-src 'self'")
    expect(csp).not.toContain('form-action')
    expect(response.headers.get('cache-control')).toBe('no-store')

    const wrong = await post(new URL(state.page === 'password' ? state.action : '', issuer).href, {
      login: 'admin@example.test',
      password: 'no',
    })
    expect(stateOf(wrong.html)).toMatchObject({
      page: 'password',
      username: 'admin@example.test',
      invalid: true,
    })
    const done = await post(new URL(first.location, issuer).href, {
      login: 'admin@example.test',
      password: PASSWORD,
    })
    expect(done.response.status).toBe(303)

    const error = await visit(`${issuer}/auth?client_id=nobody`)
    expect(error.response.status).toBe(400)
    expect(stateOf(error.html)).toMatchObject({
      page: 'error',
      status: 400,
      title: 'Bad Request',
      message: 'The application is not known here.',
    })
    const device = await visit(`${issuer}/device?user_code=ABCD-EFGH`)
    expect(stateOf(device.html)).toMatchObject({
      page: 'device',
      action: '/idp/device',
      userCode: 'ABCD-EFGH',
    })
  })

  test("serves the build's files, never the document, and nothing beside them", async () => {
    const { issuer } = await idp
    const script = await fetch(`${issuer}/assets/page.js`)
    expect(await script.text()).toBe('export {}')
    expect(script.headers.get('cache-control')).toContain('immutable')
    expect((await fetch(`${issuer}/favicon.svg`)).status).toBe(200)
    expect(await (await fetch(`${issuer}/robots.txt`)).text()).toContain('Disallow: /')
    for (const path of [
      '/index.html',
      '/assets/../index.html',
      '/assets/%2e%2e/index.html',
      '/assets/.hidden',
      // An encoded slash inside a segment that does not start with a dot.
      `/assets/a${'%2F..'.repeat(20)}%2Fetc%2Fhostname`,
      '/assets/%2Fetc%2Fhostname',
      '/assets/a%5C..%5Cpage.js',
      '/static/main.css',
    ])
      expect((await fetch(`${issuer}${path}`)).status).toBe(404)
  })
})

describe('the plain pages', () => {
  const idp = start({
    frontend: { issuer: 'Plain & Simple', extra: { admin: 'admin@example.test' } },
  })
  afterAll(async () => (await idp).stop())

  test('are forms with the names and addresses the issuer reads', async () => {
    const { issuer } = await idp
    const first = await visit(authorize(issuer))
    const { html } = await visit(new URL(first.location, issuer).href)
    expect(html).toContain('<title>Plain &amp; Simple</title>')
    expect(html).toContain('<h1>Sign in to Plain &amp; Simple</h1>')
    // The administrator's address, when the deployment gives it.
    expect(html).toMatch(/id="login" name="login"[^>]*value="admin@example.test"/)
    expect(html).toContain('id="password" name="password"')
    expect(html).toMatch(/<button id="submit-login" type="submit">Sign in<\/button>/)
    expect(action(html, issuer)).toBe(
      new URL(first.location.replace('/auth?', '/auth/local?'), issuer).href
    )
    const wrong = await post(action(html, issuer), { login: '"><b>x', password: 'no' })
    expect(wrong.html).toContain('value="&#34;&gt;&lt;b&gt;x"')
    expect(wrong.html).toContain('id="login-error"')
    expect((await visit(`${issuer}/device`)).html).toContain('<h1>Connect a terminal</h1>')
    const error = await visit(`${issuer}/auth?client_id=nobody`)
    expect(error.html).toContain('<p>400 Bad Request</p>')
  })
})

test('a folder that is not a build stops the issuer at start', async () => {
  await expect(start({ frontend: { dir: '/nonexistent' } })).rejects.toThrow('is not a folder')
  const empty = mkdtempSync(join(tmpdir(), 'auth-empty-'))
  try {
    await expect(start({ frontend: { dir: empty } })).rejects.toThrow('has no index.html')
  } finally {
    rmSync(empty, { recursive: true, force: true })
  }
})
