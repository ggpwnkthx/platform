/**
 * The built site, served as a CDN would serve it: every file with the headers its `_headers`
 * names, and the document for every other address. For the browser checks, and for the
 * examples that serve their own site.
 *
 * PLATFORM_TLS_CERT and PLATFORM_TLS_KEY make it serve TLS: the relay admits HTTPS origins
 * alone, so a site that opens a session is served over TLS.
 */
import { statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

const [dir = '.dist', port = '4173'] = process.argv.slice(2)
const root = isAbsolute(dir) ? dir : join(process.cwd(), dir)
const headers = Object.fromEntries(
  (await Bun.file(join(root, '_headers')).text())
    .split('\n')
    .slice(1)
    .filter((line) => line.includes(': '))
    .map((line) => {
      const [name, ...value] = line.trim().split(': ')
      return [name!, value.join(': ')]
    })
)
/** The file of an address: a folder is its index, and an address that names none is the site. */
const fileOf = async (path: string) => {
  const address = path === '/' ? 'index.html' : path.replace(/^\/+/, '')
  const candidates = address.endsWith('/') ? [`${address}index.html`] : [address]
  for (const candidate of candidates) {
    const file = join(root, candidate)
    try {
      if (statSync(file).isFile()) return Bun.file(file)
    } catch {
      // Not there: the next one, and then the site's own document.
    }
  }
  return Bun.file(join(root, 'index.html'))
}
const tls =
  process.env.PLATFORM_TLS_CERT && process.env.PLATFORM_TLS_KEY
    ? {
        cert: await Bun.file(process.env.PLATFORM_TLS_CERT).arrayBuffer(),
        key: await Bun.file(process.env.PLATFORM_TLS_KEY).arrayBuffer(),
      }
    : undefined
Bun.serve({
  port: Number(port),
  tls,
  async fetch(request) {
    const path = new URL(request.url).pathname
    const found = await fileOf(path)
    return new Response(found, { headers })
  },
})
console.log(`serving ${root} on ${port}`)
