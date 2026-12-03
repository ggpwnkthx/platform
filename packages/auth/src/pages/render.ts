/**
 * The pages and their files. The pages themselves are a site's build: `frontend.dir` is a
 * folder with an index.html and the files it names, as the platform's interface builds it
 * (packages/ui/sign-in). Every page is that one document, with the page's state in it as
 * JSON, and a <base> at the issuer's path, so the document's relative addresses (./assets/…)
 * are the issuer's files whatever page it is shown at. The forms post to the addresses the
 * state gives, as plain forms, so nothing the issuer reads changes with the pages.
 *
 * Without `frontend.dir` the pages are plain HTML forms, unstyled: the issuer on its own,
 * as its tests and a configuration with no site see it (src/pages/plain.ts).
 */
import { readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import type { Config } from '../config/types.ts'
import { attribute, stateJSON } from './html.ts'
import { plain } from './plain.ts'
import type { Page, PageState } from './types.ts'

const robots = 'User-agent: *\nDisallow: /\n'

const stat = (path: string) => {
  try {
    return statSync(path)
  } catch {
    return null
  }
}
const isDir = (path: string) => stat(path)?.isDirectory() ?? false
const isFile = (path: string) => stat(path)?.isFile() ?? false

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
      ? `${this.document.head}<script type="application/json" id="sign-in-state">${stateJSON(state)}</script>${this.document.rest}`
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
