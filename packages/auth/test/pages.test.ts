/**
 * The sign-in pages: a site customizes them with a folder laid out as this package's web/,
 * written as Go templates. The Campaigns example's folder (examples/campaigns/auth) is the
 * one tested here, as its platform.json names it, in the built-in light theme: its own theme
 * is written from its interface's by the site's build (examples/campaigns/test/theme.test.ts).
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { escapeHTML, Templates } from '../src/templates.ts'
import { action, HASH, PASSWORD, post, start, visit } from './helpers.ts'

const campaigns = join(import.meta.dir, '..', '..', '..', 'examples', 'campaigns')
const frontend = {
  dir: join(campaigns, 'auth'),
  issuer: 'Campaigns',
  logoURL: 'theme/logo.svg',
  extra: {
    tagline: 'Plan, buy & measure.',
    site: 'https://app.example.test',
    notice: 'An example.',
    help: 'mailto:help@example.com',
  },
}
const idp = await start({ frontend, path: '/idp' })
afterAll(() => idp.stop())
const authorize = `${idp.issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid+email&code_challenge=x&code_challenge_method=S256`

describe("the Campaigns site's pages", () => {
  test('the password form, as e2e/compose.ts finds it', async () => {
    const first = await visit(authorize)
    expect(first.location).toStartWith('/idp/auth/local?req=')
    const { html } = await visit(new URL(first.location, idp.issuer).href)
    expect(html).toContain('<title>Campaigns</title>')
    expect(html).toContain('<p class="theme-tagline">Plan, buy &amp; measure.</p>')
    expect(html).toContain('<a class="theme-navbar__logo-wrap" href="https://app.example.test">')
    expect(html).toContain('href="/idp/static/look.css"')
    expect(html).toContain('href="/idp/theme/styles.css"')
    expect(html).toContain('<link rel="icon" href="/idp/theme/favicon.svg">')
    expect(html).toContain('src="/idp/theme/logo.svg"')
    expect(html).toMatch(/id="login" name="login"[^>]*autofocus/)
    expect(html).toContain('id="password" name="password"')
    expect(html).toMatch(/<button[^>]*id="submit-login"[^>]*>Sign in<\/button>/)
    expect(html).toContain('<a href="mailto:help@example.com">Get help</a>')
    const wrong = await post(action(html, idp.issuer), {
      login: 'admin@example.test',
      password: 'no',
    })
    expect(wrong.html).toContain('That email address and password do not match an account.')
  })

  test('the choice of connectors, the error page and the device pages', async () => {
    await idp.storage.sql`INSERT INTO connectors (id, type, name, config)
      VALUES ('corporate', 'oidc', 'Corporate', ${JSON.stringify({ issuer: 'https://login.invalid', clientID: 'x' })})`
    try {
      const choice = await visit(authorize)
      expect(choice.html).toContain('<span class="auth-btn-icon auth-btn-icon--oidc"></span>')
      expect(choice.html).toContain('Continue with Corporate')
      const local = /href="(\/idp\/auth\/local\?req=[^"]+)"/.exec(choice.html)![1]!
      expect((await visit(new URL(local, idp.issuer).href)).html).toContain(
        'Use another way to sign in'
      )
    } finally {
      await idp.storage.sql`DELETE FROM connectors`
    }
    const error = await visit(`${idp.issuer}/auth?client_id=nobody`)
    expect(error.html).toContain('The sign-in did not go through')
    expect(error.html).toContain('quote: Bad Request')
    const device = await visit(`${idp.issuer}/device?user_code=ABCD-EFGH`)
    expect(device.html).toContain('Connect a terminal')
    expect(device.html).toContain('value="ABCD-EFGH"')
    expect(action(device.html, idp.issuer)).toBe(`${idp.issuer}/device`)
  })

  test("its files replace the issuer's at the same path, and the rest are the issuer's", async () => {
    const theme = await fetch(`${idp.issuer}/theme/styles.css`)
    expect(await theme.text()).toContain('--auth-accent:')
    expect(theme.headers.get('content-type')).toStartWith('text/css')
    expect(await (await fetch(`${idp.issuer}/static/look.css`)).text()).toContain(
      'var(--auth-accent)'
    )
    expect(await (await fetch(`${idp.issuer}/static/img/oidc-icon.svg`)).text()).toContain(
      '#4263eb'
    )
    expect(await (await fetch(`${idp.issuer}/static/img/email-icon.svg`)).text()).toContain('<svg')
    expect(await (await fetch(`${idp.issuer}/static/main.css`)).text()).toContain('.auth-container')
    expect(await (await fetch(`${idp.issuer}/robots.txt`)).text()).toContain('Disallow: /')
    for (const path of [
      '/static/../templates/login.html',
      '/static/%2e%2e/templates/login.html',
      '/theme/%2e%2e%2fdark/styles.css',
      // An encoded slash inside a segment that does not start with a dot: package.json is
      // three folders up from the site's static/, and /etc/hostname far above it.
      '/static/x%2F..%2F..%2F..%2Fpackage.json',
      '/static/x%2F..%2F..%2F..%2F..%2Fpackage.json',
      `/static/a${'%2F..'.repeat(20)}%2Fetc%2Fhostname`,
      `/theme/a${'%2F..'.repeat(20)}%2Fetc%2Fhostname`,
      '/static/%2Fetc%2Fhostname',
      '/static/img%5C..%5C..%5Cmain.css',
      '/templates/login.html',
      '/static/.hidden',
    ])
      expect((await fetch(`${idp.issuer}${path}`)).status).toBe(404)
  })
})

test("the built-in password form opens with the administrator's address", () => {
  const read = (name: string) =>
    readFileSync(join(import.meta.dir, '..', 'web', 'templates', name), 'utf8')
  const templates = Templates.parse(
    {
      'header.html': read('header.html'),
      'footer.html': read('footer.html'),
      'password.html': read('password.html'),
    },
    {
      issuer: () => 'platform',
      logo: () => 'theme/logo.svg',
      url: (_: string, a: string) => `/${a}`,
      extra: (k: string) => (k === 'admin' ? 'admin@example.test' : ''),
    }
  )
  const html = templates.render('password.html', {
    PostURL: '/auth/local?req=1',
    UsernamePrompt: 'Email Address',
  })
  expect(html).toMatch(/id="login"[^>]*value="admin@example.test"/)
  expect(html).toMatch(/id="password"[^>]*autofocus/)
  expect(html.trimStart()).toStartWith('<!DOCTYPE html>')
})

describe('the template language', () => {
  const render = (src: string, data: unknown = {}, funcs = {}) =>
    Templates.parse({ t: src }, funcs).render('t', data)

  test('fields, variables, pipes and parentheses', () => {
    expect(render('{{ .A.B }}|{{ $.A.B }}|{{ .Missing.X }}', { A: { B: 'x' } })).toBe('x|x|')
    expect(render('{{ .N | default "none" | upper }}')).toBe('NONE')
    expect(render('{{ or .A (print "b" "c") }}{{ and 1 .A }}', { A: '' })).toBe('bc')
    expect(render('{{ $x := .A }}{{ $x }}{{ $x = "y" }}{{ $x }}', { A: 'a' })).toBe('ay')
    expect(
      render('{{ len .L }} {{ index .L 1 }} {{ eq .A "a" "b" }} {{ ne 1 2 }} {{ not .A }}', {
        L: [1, 2],
        A: 'b',
      })
    ).toBe('2 2 true true false')
    expect(render('{{ "a\\"b" }}{{ `raw` }}{{ 3 }}{{ true }}{{ nil }}')).toBe('a&#34;braw3true')
  })

  test('if, else if, else, range, with', () => {
    const t = '{{ if .A }}a{{ else if .B }}b{{ else }}c{{ end }}'
    expect([render(t, { A: 1 }), render(t, { B: 1 }), render(t, {})]).toEqual(['a', 'b', 'c'])
    expect(
      render('{{ range $i, $v := .L }}{{ $i }}={{ $v }};{{ else }}none{{ end }}', { L: ['x', 'y'] })
    ).toBe('0=x;1=y;')
    expect(render('{{ range .L }}{{ . }}{{ else }}none{{ end }}', { L: [] })).toBe('none')
    expect(render('{{ range $k, $v := .M }}{{ $k }}{{ $v }}{{ end }}', { M: { b: 2, a: 1 } })).toBe(
      'a1b2'
    )
    expect(render('{{ with .A }}{{ .B }}{{ else }}no{{ end }}', { A: { B: 'in' } })).toBe('in')
  })

  test('trimming and comments', () => {
    expect(render('a  {{- "b" -}}  \n c')).toBe('abc')
    expect(render('{{- /* a comment with }} in it */ -}}\n  x')).toBe('x')
    expect(render('{{/* c */}}x')).toBe('x')
    expect(render('{{ -1 }}')).toBe('-1')
  })

  test('templates call one another with a new dot', () => {
    const t = Templates.parse({ a: '[{{ template "b" .X }}]', b: '{{ .Y }}{{ $.Y }}' }, {})
    expect(t.render('a', { X: { Y: 'y' } })).toBe('[yy]')
    expect(Templates.parse({ a: '{{ template "nope" . }}' }, {}).missing()).toEqual(['nope'])
  })

  test('everything written is escaped', () => {
    expect(render('<b>{{ .X }}</b>', { X: `<script>"'&` })).toBe(
      '<b>&lt;script&gt;&#34;&#39;&amp;</b>'
    )
    expect(escapeHTML(undefined)).toBe('')
  })

  test('what it does not understand is an error when the pages load', () => {
    for (const src of [
      '{{ if .A }}',
      '{{ end }}',
      '{{ else }}',
      '{{ define "x" }}{{ end }}',
      '{{ .A',
      '{{ | }}',
      '{{ /* x }}',
    ])
      expect(() => Templates.parse({ t: src }, {})).toThrow()
    expect(() => render('{{ nofunc 1 }}')).toThrow('function nofunc not defined')
    expect(
      Templates.parse(
        { t: '{{ if (safeHTML .X) }}{{ .Y | trimSuffix "x" }}{{ end }}' },
        {}
      ).missing()
    ).toEqual(['function safeHTML', 'function trimSuffix'])
  })
})

test('a missing theme or folder stops the issuer at start', async () => {
  await expect(start({ frontend: { theme: 'nope' } })).rejects.toThrow('themes/nope')
  await expect(start({ frontend: { dir: '/nonexistent' } })).rejects.toThrow('is not a folder')
  await expect(start({ frontend: { themeDir: '/nonexistent' } })).rejects.toThrow(
    'frontend.themeDir'
  )
})

test('a theme folder of its own is served at theme/, and nothing beside it', async () => {
  const themeDir = mkdtempSync(join(tmpdir(), 'auth-theme-'))
  writeFileSync(join(themeDir, 'styles.css'), ':root{--auth-accent:#f15a2b}')
  writeFileSync(join(themeDir, 'favicon.png'), 'png')
  const own = await start({ frontend: { themeDir, extra: { favicon: 'theme/favicon.png' } } })
  try {
    expect(await (await fetch(`${own.issuer}/theme/styles.css`)).text()).toContain('#f15a2b')
    expect((await fetch(`${own.issuer}/theme/logo.svg`)).status).toBe(404)
    for (const path of ['/theme/..%2Fstyles.css', `/theme/a${'%2F..'.repeat(20)}%2Fetc%2Fhostname`])
      expect((await fetch(`${own.issuer}${path}`)).status).toBe(404)
    const first = await visit(authorize.replace(/^http:\/\/[^/]+\/idp/, own.issuer))
    const { html } = await visit(new URL(first.location, own.issuer).href)
    expect(html).toContain('<link rel="icon" href="/theme/favicon.png">')
  } finally {
    own.stop()
    rmSync(themeDir, { recursive: true, force: true })
  }
})

test('every page is drawn with the built-in templates and themes', async () => {
  for (const theme of ['light', 'dark']) {
    const bare = await start({ frontend: { theme } })
    try {
      const first = await visit(authorize.replace(/^http:\/\/[^/]+\/idp/, bare.issuer))
      const { html } = await visit(new URL(first.location, bare.issuer).href)
      expect(html).toContain('<title>Platform</title>')
      expect(await (await fetch(`${bare.issuer}/theme/styles.css`)).text()).toContain(
        '--auth-paper:'
      )
      expect((await fetch(`${bare.issuer}/theme/logo.svg`)).status).toBe(200)
      const done = await post(action(html, bare.issuer), {
        login: 'admin@example.test',
        password: PASSWORD,
      })
      expect(done.response.status).toBe(303)
      expect((await visit(`${bare.issuer}/device`)).html).toContain('Sign in a device')
    } finally {
      bare.stop()
    }
  }
  expect(HASH).toStartWith('$2')
})
