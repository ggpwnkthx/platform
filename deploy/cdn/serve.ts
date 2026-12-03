/**
 * The built site, served as a CDN would serve it: every file with the headers its `_headers`
 * names, and the document for every other address. For the browser checks.
 */
import { statSync } from 'node:fs'
import { join } from 'node:path'

const [dir = '.dist', port = '4173'] = process.argv.slice(2)
const root = join(process.cwd(), dir)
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
Bun.serve({
  port: Number(port),
  async fetch(request) {
    const path = new URL(request.url).pathname
    const found = await fileOf(path)
    return new Response(found, { headers })
  },
})
console.log(`serving ${root} on ${port}`)
