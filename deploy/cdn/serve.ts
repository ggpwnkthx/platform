/**
 * The built site, served as a CDN would serve it: every file with the headers its `_headers`
 * names, and the document for every other address. For the browser checks.
 */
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
Bun.serve({
  port: Number(port),
  async fetch(request) {
    const path = new URL(request.url).pathname
    const file = Bun.file(join(root, path === '/' ? 'index.html' : path))
    const found = (await file.exists()) ? file : Bun.file(join(root, 'index.html'))
    return new Response(found, { headers })
  },
})
console.log(`serving ${root} on ${port}`)
