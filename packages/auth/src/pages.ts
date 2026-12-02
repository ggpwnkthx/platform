/**
 * The sign-in pages. The issuer says which page to show and what is on it (a `Page`); the
 * pages themselves are a site's build: `frontend.dir` is a folder with an index.html and the
 * files it names, as the platform's interface builds it (packages/ui/sign-in). Every page
 * is that one document, with the page's state in it as JSON:
 *
 *   <script type="application/json" id="sign-in-state">{"page":"password",...}</script>
 *
 * and a <base> at the issuer's path, so the document's relative addresses (./assets/…)
 * are the issuer's files whatever page it is shown at. The forms post to the addresses the
 * state gives, as plain forms, so nothing the issuer reads changes with the pages.
 *
 * Without `frontend.dir` the pages are plain HTML forms, unstyled: the issuer on its own,
 * as its tests and a configuration with no site see it.
 */
import { readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import type { Config } from './config.ts'

/** A way to sign in, as the choice offers it. */
export interface Choice {
  id: string
  name: string
  type: string
  /** Where choosing it leads. */
  url: string
}

/** A page, and what is on it. */
export type Page =
  /** The choice of how to sign in, when there is more than one way. */
  | { page: 'choose'; choices: Choice[] }
  /**
   * An account with a password: a form that posts `login` and `password` to `action`.
   * `username` is what was typed before, `invalid` says it did not match, and `back` leads
   * to the other ways to sign in, when there are any.
   */
  | { page: 'password'; action: string; back: string; username: string; invalid: boolean }
  /** Where a person types a device's code: a form that posts `user_code` to `action`. */
  | { page: 'device'; action: string; userCode: string; invalid: boolean }
  /** A device is signed in: `client` is the application's name. */
  | { page: 'device-done'; client: string }
  /** A sign-in that cannot go on: the HTTP status, its name, and the reason. */
  | { page: 'error'; status: number; title: string; message: string }

/**
 * What a page is given: the page, and the configuration's `frontend.extra`, values the
 * deployment hands the pages (the platform's stacks set `site`, the site's address, and
 * `admin`, the address the password form opens with).
 */
export type PageState = Page & { extra: Record<string, string> }

const robots = 'User-agent: *\nDisallow: /\n'

/** The pages and their files. */
export class Pages {
  private constructor(
    private readonly config: Config,
    /** The built document, cut where the state goes; null for the plain pages. */
    private readonly document: { head: string; rest: string } | null
  ) {}

  static load(config: Config): Pages {
    const { dir } = config.frontend
    if (!dir) return new Pages(config, null)
    if (!isDir(dir)) throw new Error(`frontend.dir: ${dir} is not a folder.`)
    const index = join(dir, 'index.html')
    if (!isFile(index))
      throw new Error(`frontend.dir: ${dir} has no index.html. Build the sign-in pages into it.`)
    const html = readFileSync(index, 'utf8')
    const head = /<head[^>]*>/i.exec(html)
    const end = html.search(/<\/head>/i)
    if (!head || end < 0) throw new Error(`frontend.dir: ${index} has no <head>.`)
    const at = head.index + head[0].length
    // The base comes first in the head, before anything that names an address.
    const base = `<base href="${attribute(`${config.basePath}/`)}">`
    return new Pages(config, {
      head: html.slice(0, at) + base + html.slice(at, end),
      rest: html.slice(end),
    })
  }

  page(page: Page, status = 200): Response {
    const state: PageState = { ...page, extra: this.config.frontend.extra }
    const body = this.document
      ? `${this.document.head}<script type="application/json" id="sign-in-state">${json(state)}</script>${this.document.rest}`
      : plain(state, this.config.frontend.issuer)
    return new Response(body, {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        // The pages are files of the issuer's own: no script or style is written in them. A
        // form posts on to the application, so form-action is left open.
        'Content-Security-Policy': [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self'",
          "img-src 'self'",
          "font-src 'self'",
          "connect-src 'none'",
          "object-src 'none'",
          "frame-ancestors 'none'",
          "base-uri 'self'",
        ].join('; '),
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    })
  }

  /** A file of the built pages, other than the document itself, or robots.txt. */
  file(path: string): Response | null {
    const { dir } = this.config.frontend
    // Decoded before it is split, so an encoded slash (%2F) is a slash like any other, and
    // checked as such: no empty, hidden or parent segment, no backslash, no NUL.
    let segments: string[]
    try {
      segments = decodeURIComponent(path).split('/')
    } catch {
      return null
    }
    if (segments.some((s) => !s || s.startsWith('.') || /[\\\0]/.test(s))) return null
    if (dir && path !== 'index.html') {
      const file = join(dir, ...segments)
      // And whatever the segments are, the file is under the folder it is served from.
      if (file.startsWith(join(dir, sep)) && isFile(file))
        return new Response(Bun.file(file), {
          headers: {
            // The build names what it bundles by its content: it never changes at an address.
            'Cache-Control':
              segments[0] === 'assets'
                ? 'public, max-age=31536000, immutable'
                : 'public, max-age=3600',
            'X-Content-Type-Options': 'nosniff',
          },
        })
    }
    if (path === 'robots.txt')
      return new Response(robots, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    return null
  }
}

/** The state as JSON a <script> holds: nothing in it can close the element. */
const json = (state: PageState) =>
  JSON.stringify(state).replace(
    /[<>&\u2028\u2029]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  )

const escapeHTML = (value: unknown) =>
  `${value ?? ''}`.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&#34;', "'": '&#39;' })[c]!
  )
const attribute = escapeHTML

/** HTML already written. */
class Safe {
  constructor(readonly text: string) {}
  toString() {
    return this.text
  }
}
/** HTML with every value escaped but what is itself HTML, or a list of it. */
const html = (strings: TemplateStringsArray, ...values: unknown[]): Safe =>
  new Safe(
    strings.reduce((out, text, at) => {
      const value = values[at - 1]
      const write = (v: unknown) => (v instanceof Safe ? v.text : escapeHTML(v))
      return out + (Array.isArray(value) ? value.map(write).join('') : write(value)) + text
    })
  )
const none = new Safe('')

/** The pages without a site's build: plain forms, with the same names and addresses. */
function plain(state: PageState, name: string): string {
  const field = (id: string, label: string, type: string, complete: string, value: string) =>
    html`<p><label for="${id}">${label}</label><br><input id="${id}" name="${id}" type="${type}" autocomplete="${complete}" value="${value}" required></p>`
  const problem = (invalid: boolean, text: string) =>
    invalid ? html`<p id="login-error" role="alert">${text}</p>` : none
  const page = (title: string, body: Safe) =>
    html`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${name}</title></head><body><main><h1>${title}</h1>${body}</main></body></html>`
      .text
  switch (state.page) {
    case 'choose':
      return page(
        `Sign in to ${name}`,
        html`<ul>${state.choices.map((c) => html`<li><a href="${c.url}">Continue with ${c.name}</a></li>`)}</ul>`
      )
    case 'password':
      return page(
        `Sign in to ${name}`,
        html`<form method="post" action="${state.action}">${field('login', 'Email address', 'text', 'username', state.username || state.extra.admin || '')}${field('password', 'Password', 'password', 'current-password', '')}${problem(state.invalid, 'That email address and password do not match an account.')}<button id="submit-login" type="submit">Sign in</button></form>${state.back ? html`<p><a href="${state.back}">Use another way to sign in</a></p>` : none}`
      )
    case 'device':
      return page(
        'Connect a terminal',
        html`<form method="post" action="${state.action}">${field('user_code', 'Code', 'text', 'off', state.userCode)}${problem(state.invalid, 'That code is wrong or has expired.')}<button id="submit-login" type="submit">Continue</button></form>`
      )
    case 'device-done':
      return page(
        `${state.client} is signed in`,
        html`<p>Go back to your terminal. You can close this page.</p>`
      )
    case 'error':
      return page(
        'The sign-in did not go through',
        html`<p>${state.message}</p><p>${state.status} ${state.title}</p>`
      )
  }
}

const stat = (path: string) => {
  try {
    return statSync(path)
  } catch {
    return null
  }
}
const isDir = (path: string) => stat(path)?.isDirectory() ?? false
const isFile = (path: string) => stat(path)?.isFile() ?? false
